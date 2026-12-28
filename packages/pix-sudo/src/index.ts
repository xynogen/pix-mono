/**
 * pix-sudo — Pi extension
 *
 * Registers a `sudo_run` tool. Before execution the user sees ONE coloured
 * overlay with two stages:
 *
 *   Stage 1 — confirm
 *     Shows AI intent; the command stays in its transcript tool card. Allow/Deny.
 *     Auto-denies after 60 s.
 *
 *   Stage 2 — password (skipped when a valid PAM ticket already exists)
 *     Inline masked input (● per char) inside the same overlay.
 *     Enter submits, Esc cancels, 60 s inactivity auto-cancels.
 *
 * Security notes:
 *   - Password never leaves JS memory; never written to disk.
 *   - Every command still requires explicit per-call confirmation in the UI,
 *     except under /nuclear after the user picks "Allow — root this session".
 *   - The validated password stays in memory for 30 min after its last use
 *     (like sudo's own ticket, which cannot match here: each detached sudo
 *     run gets a new session id). A repeat call skips the password but NOT the
 *     confirm. A rejected password or /new forgets it.
 *   - No UI (JSON / print mode) = blocked with isError immediately.
 *   - RPC (ACP clients) = select() confirm, password in the client's unmasked input.
 *   - Output truncated to 50 KB / 2000 lines.
 */

import {
	COMMAND_HINT,
	type OverlayResult,
	type OverlayUI,
	showOverlay,
} from "@xynogen/pix-pretty/gate-overlay";
import { icon } from "@xynogen/pix-pretty/icon-catalog";
import {
	fileChangeText,
	gatedCancelResult,
	gatedCommandOutput,
	gatedProgress,
	gatedRejectionFields,
} from "@xynogen/pix-pretty/shell-tool";
import { getUnattendedMode } from "@xynogen/pix-runtime";
import { getErrorMessage } from "@xynogen/pix-runtime/errors";
import { editSchema, prepareEditArguments, readText } from "@xynogen/pix-runtime/files";
import { initHashline } from "@xynogen/pix-runtime/hashline";
import type { AgentToolUpdateCallback, EventBus, ExtensionAPI } from "@xynogen/pix-runtime/host";
import { once } from "@xynogen/pix-runtime/once";
import { hostSupports } from "@xynogen/pix-runtime/platform";
import { privilegedFileView } from "@xynogen/pix-runtime/privileged-files";
import { runToolExecution } from "@xynogen/pix-runtime/tool-execution";
import { Type } from "typebox";
import {
	detectAuthFailure,
	hasValidTicket,
	runWithSudo,
	type SudoResult,
	validateSudoPassword,
} from "./lib.ts";
import { renderSudoCall, renderSudoResult } from "./render.ts";
import { type SudoDetailFields, type SudoResultDetails, sudoBase } from "./result.ts";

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

function fail(params: SudoParams, text: string, fields: SudoDetailFields): SudoToolResult {
	return {
		content: [{ type: "text", text }],
		details: { ...sudoBase(displayCommand(params), params.reason), ...fields },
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
	params: SudoParams,
	cached: boolean,
	nuclear: boolean,
	signal: AbortSignal | undefined,
	validation: { error?: unknown },
): Promise<OverlayResult> {
	const intent = params.reason?.trim();
	const common = {
		state: { events, source: "sudo_run" },
		signal,
		icon: icon("lock"),
		title: intent || "Root Command Request",
		// File actions: the content or hunks are part of what gets approved.
		command: [displayCommand(params), fileChangeText(params)].filter(Boolean).join("\n"),
		accent: "error",
		timeoutMs: ROOT_PROMPT_TIMEOUT_MS,
		approveValue: ["yes", "session"],
	} as const;
	const body = [COMMAND_HINT, ...(intent ? [] : ["No reason provided by AI"])];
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
	if (result.rejected) {
		return fail(
			params,
			`sudo authentication failed — sudo rejected the credentials when running the command.\n${result.stderr}`,
			{
				...gatedRejectionFields(result.code, result.stderr),
				truncated: false,
				errorKind: "authentication",
			},
		);
	}
	const labelled = [
		result.stdout && `[stdout]\n${result.stdout}`,
		result.stderr && `[stderr]\n${result.stderr}`,
	]
		.filter(Boolean)
		.join("\n");
	const output = gatedCommandOutput(result, `Exit code: ${result.code}`, labelled);
	return {
		content: output.content,
		details: {
			...sudoBase(displayCommand(params), params.reason),
			...output.fields,
			...(result.view ? { view: result.view } : {}),
		},
		isError: output.isError,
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
	const base = sudoBase(command, params.reason);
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

	gatedProgress(update, base, "awaiting-approval", "Awaiting root approval…");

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
		return gatedCancelResult(base, overlayResult.action);

	if (validation.error)
		return fail(params, `sudo_run failed: ${getErrorMessage(validation.error)}`, {
			outcome: "error",
			errorKind: "authentication",
		});

	if (overlayResult.choice === "session") {
		session.allowed = true;
		ctx.ui.notify("Root allowed for this session — until /nuclear is off or /new.", "warning");
	}

	gatedProgress(update, base, "running", "Running as root…");
	// Password validation (`sudo -v`) only gates the overlay; its ticket may not
	// carry over to a new process, so the command gets the password again.
	const password = overlayResult.password || remembered;
	let rejected = false;
	const run = async (script: string, input?: string) => {
		const r = await runWithSudo(script, password, signal, input);
		rejected ||= r.rejected === true;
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
	if (!hostSupports({ os: ["linux", "darwin", "android"] })) return;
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
					details: {
						...sudoBase(displayCommand(params), params.reason),
						...(cancelled
							? { outcome: "cancelled" as const, cancellationKind: "aborted" as const }
							: { outcome: "error" as const, errorKind: "execution" as const }),
					},
					isError: !cancelled,
				}),
				execute: ({ update }) => runSudo(params, signal, update, ctx, pi.events, session),
			});
		},

		renderCall: renderSudoCall,
		renderResult: renderSudoResult,
	});
}
