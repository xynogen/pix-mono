/**
 * pix-pretty/select-fallback — permission dialog for hosts without custom overlays.
 *
 * In RPC mode (ACP clients) `ui.custom()` resolves undefined without building the
 * component. The same decision is then asked through the host's `select()` dialog.
 * A password is typed in a masked desktop dialog on the machine that runs Pi,
 * or, when the user sets `gate.passwordInput: "client"`, in the client's unmasked input.
 */

import { config as pixConfig } from "@xynogen/pix-runtime/config";
import { askSecretDialog, secretDialogTool } from "@xynogen/pix-runtime/secret-dialog";
import { gateSection } from "@xynogen/pix-runtime/sections";
import type { OverlayChoice, OverlayConfig, OverlayResult, SudoConfig } from "./gate-overlay.ts";
import { stripEscapes } from "./sanitize.ts";

export interface SelectUI {
	notify?(message: string, type?: "info" | "warning" | "error"): void;
	select?(
		title: string,
		options: string[],
		opts?: { signal?: AbortSignal; timeout?: number },
	): Promise<string | undefined>;
	input?(
		title: string,
		placeholder?: string,
		opts?: { signal?: AbortSignal; timeout?: number },
	): Promise<string | undefined>;
}

/** Body line for the TUI, where the tool card is visible. `select()` shows `config.command` instead. */
export const COMMAND_HINT = "Review the command in the tool card below.";

/** Typing time for the desktop dialog, which cannot report keypresses to stop the prompt timer. */
const SECRET_TIMEOUT_MS = 120_000;

/** Seam for tests: no real dialog may open. */
export interface SecretDialog {
	tool: typeof secretDialogTool;
	ask: typeof askSecretDialog;
	/** The user's opt-in to type passwords in the client. */
	inClient?: () => boolean;
}

const passwordInClient = () => pixConfig(gateSection).passwordInput === "client";

/** Unmasked: the client shows the text and may log it. Only used after the opt-in. */
function clientDialog(ui: SelectUI): SecretDialog | undefined {
	const input = ui.input?.bind(ui);
	if (!input) return undefined;
	return {
		tool: () => "zenity",
		ask: async (_tool, { title, label, signal, timeoutMs }) => {
			const value = await input(`${title}\n${label} (NOT masked)`, undefined, {
				signal,
				timeout: timeoutMs,
			});
			return value === undefined ? { action: "cancelled" } : { action: "entered", value };
		},
	};
}

export async function selectOverlay(
	ui: SelectUI,
	config: OverlayConfig,
	choices: readonly OverlayChoice[],
	approveVals: readonly string[],
	dialog: SecretDialog = { tool: secretDialogTool, ask: askSecretDialog },
): Promise<OverlayResult> {
	if (!ui.select || config.signal?.aborted) return { action: "denied" };
	const inClient = config.mode === "sudo" && (dialog.inClient ?? passwordInClient)();
	const prompt = (inClient ? clientDialog(ui) : undefined) ?? dialog;
	const tool = config.mode === "sudo" ? prompt.tool() : undefined;
	// Never fall back to input() without the opt-in: it is unmasked and the client can log it.
	if (config.mode === "sudo" && !tool) {
		throw new Error(
			"Password entry needs a masked input: run Pi in a terminal, or on a desktop with zenity (Linux) or macOS. Nothing was run.",
		);
	}

	const body = (config.body ?? []).filter((line) => !config.command || line !== COMMAND_HINT);
	if (config.command) body.push(`Command: ${config.command}`);
	const title = stripEscapes([config.title, ...body].join("\n"));
	const timeout = config.timeoutMs || undefined;
	const startedAt = performance.now();
	const label = await ui.select(
		title,
		choices.map((c) => c.label),
		{ signal: config.signal, timeout },
	);
	if (config.signal?.aborted) return { action: "denied" };

	const choice = choices.find((c) => c.label === label)?.value;
	if (choice === undefined) {
		// The host reports a timeout and a dismissal the same way.
		const timedOut = timeout !== undefined && performance.now() - startedAt >= timeout;
		// Paseo keeps the card after Pi's timer ends, and a late "Allow" does nothing.
		if (timedOut)
			ui.notify?.(`Permission request expired and was denied: ${config.title}`, "warning");
		return { action: timedOut ? "timeout" : "denied" };
	}
	if (!approveVals.includes(choice)) return { action: "denied", choice };
	if (config.mode === "sudo" && tool) return askPassword(config, choice, tool, prompt);
	return { action: "approved", choice };
}

/** Same rules as the overlay's password stage: validate, retry, then fail closed. */
async function askPassword(
	config: SudoConfig,
	choice: string,
	tool: NonNullable<ReturnType<typeof secretDialogTool>>,
	dialog: SecretDialog,
): Promise<OverlayResult> {
	const maxAttempts = config.maxPasswordAttempts ?? 3;
	const label = config.passwordLabel ?? "Sudo password:";
	for (let attempt = 0; attempt < maxAttempts; attempt++) {
		const retry = attempt ? `Incorrect password — attempt ${attempt} of ${maxAttempts}\n` : "";
		const typed = await dialog.ask(tool, {
			title: stripEscapes(config.title),
			label: stripEscapes(retry + label),
			signal: config.signal,
			timeoutMs: config.timeoutMs ? SECRET_TIMEOUT_MS : undefined,
		});
		if (config.signal?.aborted) return { action: "denied" };
		if (typed.action === "timeout") return { action: "timeout" };
		if (typed.action !== "entered" || !typed.value.trim()) return { action: "denied" };
		const valid = (await config.validatePassword?.(typed.value, config.signal)) ?? true;
		if (config.signal?.aborted) return { action: "denied" };
		if (valid) return { action: "approved", password: typed.value, choice };
	}
	return { action: "denied", passwordAttemptsExhausted: true };
}
