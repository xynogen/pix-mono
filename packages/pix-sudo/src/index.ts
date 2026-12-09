/**
 * pix-sudo — Pi extension
 *
 * Registers a `sudo_run` tool. Before execution the user sees ONE coloured
 * overlay with two stages:
 *
 *   Stage 1 — confirm
 *     Shows AI intent; the command stays in its transcript tool card. Allow/Deny.
 *     Auto-denies after 60 s by default; sudo.promptTimeoutEnabled can disable it.
 *
 *   Stage 2 — password (skipped when a valid PAM ticket already exists)
 *     Inline masked input (● per char) inside the same overlay.
 *     Enter submits, Esc cancels. The first keypress disarms the initial timer.
 *
 * Security notes:
 *   - Password never leaves JS memory; never written to disk.
 *   - Every command still requires explicit per-call confirmation in the UI,
 *     except under /nuclear after the user picks "Allow — root this session".
 *   - The validated password stays in memory for 30 min after its last use
 *     (like sudo's own ticket, which cannot match here: each detached sudo
 *     run gets a new session id). A repeat call skips the password but NOT the
 *     confirm. A rejected password or /new forgets it.
 *   - No UI (RPC / JSON mode) = blocked with isError immediately.
 *   - Output truncated to 50 KB / 2000 lines.
 */

import { type OverlayResult, type OverlayUI, showOverlay } from "@xynogen/pix-pretty/gate-overlay";
import { icon } from "@xynogen/pix-pretty/icon-catalog";
import { normalizeLineEndings } from "@xynogen/pix-pretty/text";
import { getUnattendedMode } from "@xynogen/pix-runtime";
import { config } from "@xynogen/pix-runtime/config";
import { getErrorMessage } from "@xynogen/pix-runtime/errors";
import { editSchema, prepareEditArguments, readText } from "@xynogen/pix-runtime/files";
import { initHashline } from "@xynogen/pix-runtime/hashline";
import type { AgentToolUpdateCallback, EventBus, ExtensionAPI } from "@xynogen/pix-runtime/host";
import { once } from "@xynogen/pix-runtime/once";
import { truncateOutput } from "@xynogen/pix-runtime/output";
import { currentPlatform } from "@xynogen/pix-runtime/platform";
import { privilegedFileView } from "@xynogen/pix-runtime/privileged-files";
import { sudoSection } from "@xynogen/pix-runtime/sections";
import { runToolExecution } from "@xynogen/pix-runtime/tool-execution";
import { Type } from "typebox";
import {
	detectAuthFailure,
	hasValidTicket,
	MAX_OUTPUT_BYTES,
	MAX_OUTPUT_LINES,
	runWithSudo,
	type SudoResult,
	validateSudoPassword,
} from "./lib.ts";
import { renderSudoCall, renderSudoResult } from "./render.ts";
import {
	cancelResult,
	makeDetails,
	outputLineCount,
	type SudoDetailFields,
	type SudoResultDetails,
	updatePresentation,
} from "./result.ts";

export type { SudoResultDetails } from "./result.ts";

// Auto-deny the root prompt after this idle window (dead-man's switch). The
// first keypress cancels it, so it only fires when the user is truly away.
const ROOT_PROMPT_TIMEOUT_MS = 60_000;
const MAX_PASSWORD_ATTEMPTS = 3;

type SudoParams = {
	command?: string;
	reason: string;
	action?: "command" | "read" | "write" | "edit";
	path?: string;
	content?: string;
	offset?: number;
	limit?: number;
	edits?: unknown;
};
const displayCommand = (p: SudoParams) =>
	p.action && p.action !== "command" ? `${p.action} ${p.path ?? ""}` : (p.command ?? "");
/**
 * `allowed`: root allowed for this session, only under /nuclear; dropped when it turns off.
 * `password`: last validated password, kept until `until` (no expiry while `allowed`).
 */
type RootSession = { allowed: boolean; password: string; until: number };
// Renewed on every use, like a sudo ticket.
const PASSWORD_TTL_MS = 30 * 60_000;
const rememberedPassword = (s: RootSession) =>
	s.allowed || Date.now() < s.until ? s.password : "";
const SESSION_CHOICE = {
	value: "session",
	label: "Allow — root this session",
	description: "No root prompt until /nuclear is off or /new",
};
type SudoUI = OverlayUI & { notify(message: string, type?: "info" | "warning" | "error"): void };
type SudoToolResult = {
	content: { type: "text"; text: string }[];
	details: SudoResultDetails;
	isError?: boolean;
};

function fail(
	{ command: rawCommand, reason, ...rest }: SudoParams,
	text: string,
	fields: SudoDetailFields,
): SudoToolResult {
	return {
		content: [{ type: "text", text }],
		details: makeDetails(displayCommand({ command: rawCommand, reason, ...rest }), reason, fields),
		...(fields.outcome === "error" ? { isError: true } : {}),
	};
}

/**
 * Confirm the command, and collect + validate the password inside the same open
 * overlay. A validation that fails for a reason other than a wrong password is
 * stored in `validation.error` and reported after the overlay closes.
 */
function askApproval(
	ui: SudoUI,
	events: EventBus,
	{ reason }: SudoParams,
	cached: boolean,
	nuclear: boolean,
	signal: AbortSignal | undefined,
	validation: { error?: unknown },
): Promise<OverlayResult> {
	const intent = reason?.trim();
	const common = {
		state: { events, source: "sudo_run" },
		signal,
		icon: icon("lock"),
		title: intent || "Root Command Request",
		accent: "error",
		timeoutMs: config(sudoSection).promptTimeoutEnabled ? ROOT_PROMPT_TIMEOUT_MS : 0,
		approveValue: ["yes", "session"],
	} as const;
	const body = [
		"Review the command in the tool card below.",
		...(intent ? [] : ["No reason provided by AI"]),
	];
	const sessionChoices = nuclear ? [SESSION_CHOICE] : [];
	if (cached) {
		return showOverlay(ui, {
			...common,
			mode: "confirm",
			body: [...body, "(sudo session active — no password needed)"],
			choices: [
				{ value: "yes", label: "Allow — run command", description: "Run the command" },
				...sessionChoices,
				{ value: "no", label: "Deny — block command", description: "Block the command" },
			],
		});
	}
	return showOverlay(ui, {
		...common,
		mode: "sudo",
		body,
		maxPasswordAttempts: MAX_PASSWORD_ATTEMPTS,
		validatePassword: async (password, validationSignal) => {
			try {
				const result = await validateSudoPassword(password, validationSignal);
				if (detectAuthFailure(result.code, result.stderr)) return false;
				if (result.code !== 0)
					validation.error = new Error(result.stderr || "sudo password validation failed");
				return true;
			} catch (err) {
				validation.error = err;
				return true;
			}
		},
		choices: [
			{ value: "yes", label: "Allow — run command", description: "Proceed to password prompt" },
			...sessionChoices,
			{
				value: "no",
				label: "Deny — block command",
				description: "Prevent this command from running",
			},
		],
	});
}

/** Map the finished root command to its tool result. */
function commandResult(params: SudoParams, result: SudoResult): SudoToolResult {
	if (detectAuthFailure(result.code, result.stderr)) {
		return fail(
			params,
			"sudo authentication failed — sudo rejected the credentials when running the command.",
			{
				outcome: "error",
				exitCode: result.code,
				lineCount: outputLineCount(result.stderr),
				truncated: false,
				errorKind: "authentication",
				_render: normalizeLineEndings(result.stderr),
			},
		);
	}
	const combined = [
		result.stdout && `[stdout]\n${result.stdout}`,
		result.stderr && `[stderr]\n${result.stderr}`,
	]
		.filter(Boolean)
		.join("\n");
	const { text: truncatedText, truncated } = truncateOutput(combined || "(no output)");
	const suffix = truncated
		? `\n\n[Output truncated to ${MAX_OUTPUT_LINES} lines / ${MAX_OUTPUT_BYTES / 1024}KB]`
		: "";
	const rendered = normalizeLineEndings(
		[result.stdout, result.stderr].filter(Boolean).join("\n") || "(no output)",
	)
		.replace(/\n{3,}/g, "\n\n")
		.replace(/^\n+|\n+$/g, "");
	return {
		content: [{ type: "text", text: `Exit code: ${result.code}\n\n${truncatedText}${suffix}` }],
		details: makeDetails(displayCommand(params), params.reason, {
			outcome: result.code === 0 ? "success" : "error",
			exitCode: result.code,
			lineCount: outputLineCount(rendered),
			truncated,
			...(result.code === 0 ? {} : { errorKind: "exit-code" as const }),
			_render: rendered,
			...(result.view ? { view: result.view } : {}),
		}),
		isError: result.code !== 0,
	};
}

async function runSudo(
	params: SudoParams,
	signal: AbortSignal | undefined,
	update: AgentToolUpdateCallback<SudoResultDetails> | undefined,
	ctx: { hasUI: boolean; ui: SudoUI },
	events: EventBus,
	session: RootSession,
): Promise<SudoToolResult> {
	const command = displayCommand(params);
	const { reason } = params;
	if (params.action && params.action !== "command") {
		if (!params.path) throw new Error("path is required for file actions");
		if (params.action === "write" && typeof params.content !== "string")
			throw new Error("content is required for write");
		if (params.action === "edit")
			params.edits = (
				prepareEditArguments({ path: params.path, edits: params.edits }) as { edits: unknown }
			).edits;
		await initHashline();
		if (params.action === "read") readText(Buffer.alloc(0), params.offset, params.limit);
	} else if (!command.trim()) throw new Error("command is required");
	const mode = getUnattendedMode(events);
	const yolo = mode === "yolo" || mode === "nuclear";
	// The session allowance is nuclear-only; the remembered password keeps its own expiry.
	if (mode !== "nuclear") session.allowed = false;
	if (mode === "afk")
		return fail(params, "sudo_run denied immediately — AFK mode is active.", {
			outcome: "denied",
			cancellationKind: "denied",
		});
	if (!ctx.hasUI)
		return fail(params, "sudo_run requires an interactive session (no UI available).", {
			outcome: "error",
			errorKind: "no-ui",
		});

	updatePresentation(update, command, reason, "awaiting-approval");

	// A remembered password or a valid PAM ticket skips the password stage (confirm only).
	signal?.throwIfAborted();
	const remembered = rememberedPassword(session);
	const cached = remembered !== "" || (await hasValidTicket(signal));

	// YOLO auto-approves root, but only when no password must be typed:
	// it cannot be auto-typed, so a run with nothing cached still prompts.
	const validation: { error?: unknown } = {};
	let overlayResult: OverlayResult;
	if (mode === "nuclear" && session.allowed && cached) {
		ctx.ui.notify("NUCLEAR — root allowed for this session.", "warning");
		overlayResult = { action: "approved", password: "" };
	} else if (yolo && cached) {
		ctx.ui.notify(`${mode.toUpperCase()} — root command auto-approved (cached ticket).`, "warning");
		overlayResult = { action: "approved", password: "" };
	} else {
		const nuclear = mode === "nuclear";
		overlayResult = await askApproval(ctx.ui, events, params, cached, nuclear, signal, validation);
	}

	signal?.throwIfAborted();
	// Checked before anything runs: a wrong password must never reach sudo.
	if (overlayResult.passwordAttemptsExhausted)
		return fail(
			params,
			`sudo authentication failed after ${MAX_PASSWORD_ATTEMPTS} attempts — wrong password.`,
			{ outcome: "error", errorKind: "authentication" },
		);

	// Cached ticket needs no password; otherwise a blank password is a cancel.
	const missingPassword = !cached && !overlayResult.password?.trim();
	if (overlayResult.action !== "approved" || missingPassword)
		return cancelResult(command, reason, overlayResult.action);

	if (validation.error)
		return fail(params, `sudo_run failed: ${getErrorMessage(validation.error)}`, {
			outcome: "error",
			errorKind: "authentication",
		});

	if (overlayResult.choice === "session") {
		session.allowed = true;
		ctx.ui.notify("Root allowed for this session — until /nuclear is off or /new.", "warning");
	}

	updatePresentation(update, command, reason, "running");
	// Password validation (`sudo -v`) only gates the overlay; its ticket may not
	// carry over to a new process, so the command gets the password again.
	const password = overlayResult.password || remembered;
	let rejected = false;
	const run = async (script: string, input?: string) => {
		const r = await runWithSudo(script, password, signal, input);
		rejected ||= detectAuthFailure(r.code, r.stderr);
		return r;
	};
	const result =
		params.action && params.action !== "command"
			? await privilegedFileView(
					params.action,
					params.path!,
					params,
					run,
					signal,
					`sudo:${params.path}`,
				).then(({ text, view }) => ({ stdout: text, stderr: "", code: 0, view }))
			: await run(command);
	// A password sudo rejects is dropped, so the next call prompts; an accepted one is renewed.
	if (rejected) session.password = "";
	else if (password) Object.assign(session, { password, until: Date.now() + PASSWORD_TTL_MS });
	return commandResult(params, result);
}

export default function pixSudo(pi: ExtensionAPI): void {
	once(pi, "pix-sudo", () => register(pi));
}

function register(pi: ExtensionAPI): void {
	// Lives in the factory like pix-ssh's sessionHosts: Pi hands each session a fresh `pi`, so /new resets it.
	const session: RootSession = { allowed: false, password: "", until: 0 };
	// sudo does not exist on Windows (catalog: UNIX only). Registering the tool
	// there only offers the model a command that can never run.
	if (currentPlatform().os === "win32") return;
	pi.registerTool({
		name: "sudo_run",
		...({ exposure: "deferred" } as const),
		label: "Run as root",
		description:
			"Run a root action on the LOCAL machine (sudo); remote root uses ssh_run with sudo:true. " +
			"Never runs without the user's explicit approval and password. " +
			"Use only when the task genuinely requires elevated permissions " +
			"(e.g. writing to /etc, managing system services, installing packages system-wide). " +
			"You MUST provide a clear `reason` explaining why root is needed.",
		promptSnippet: "Run a root command or edit a root-owned local file",
		promptGuidelines: [
			"sudo_run: LOCAL root only. command runs a shell command; read/write/edit operate on root-owned local text files with the same hashline/exact edit schema as read/edit, so never craft sed/tee/perl to change them. Use bash/read/edit without root whenever possible; ssh_run sudo:true for remote. Always supply reason.",
		],

		// Full-width framing (rules + bg fill) baked at terminalWidth(), like pix-bash.
		renderShell: "self",

		parameters: Type.Object({
			command: Type.Optional(
				Type.String({ description: "[command] Shell command to run as root (passed to sh -c)." }),
			),
			action: Type.Optional(
				Type.Union([
					Type.Literal("command"),
					Type.Literal("read"),
					Type.Literal("write"),
					Type.Literal("edit"),
				]),
			),
			path: Type.Optional(
				Type.String({
					minLength: 1,
					description: "[read|write|edit] Absolute local file path (root-owned).",
				}),
			),
			content: Type.Optional(
				Type.String({ description: "[write] Full UTF-8 replacement content." }),
			),
			offset: Type.Optional(Type.Integer({ minimum: 1 })),
			limit: Type.Optional(Type.Integer({ minimum: 1 })),
			edits: Type.Optional(editSchema.properties.edits),
			reason: Type.String({
				description:
					"Short plain-English explanation of why root is needed. " +
					"Shown to the user as the approval title.",
			}),
		}),

		async execute(_toolCallId, params, signal, onUpdate, ctx) {
			return runToolExecution({
				signal,
				onUpdate,
				onError: (error, cancelled) => ({
					content: [
						{
							type: "text" as const,
							text: cancelled
								? "sudo_run cancelled."
								: `sudo_run failed: ${getErrorMessage(error)}`,
						},
					],
					details: makeDetails(
						displayCommand(params),
						params.reason,
						cancelled
							? { outcome: "cancelled", cancellationKind: "aborted" }
							: { outcome: "error", errorKind: "execution" },
					),
					isError: !cancelled,
				}),
				execute: ({ update }) => runSudo(params, signal, update, ctx, pi.events, session),
			});
		},

		renderCall: renderSudoCall,
		renderResult: renderSudoResult,
	});
}
