/**
 * pix-pretty/select-fallback — permission dialog for hosts without custom overlays.
 *
 * In RPC mode (ACP clients) `ui.custom()` resolves undefined without building the
 * component. The same decision is then asked through the host's `select()` dialog.
 * No timer here: these clients run long, unattended work, so a prompt waits for an
 * answer or an abort. `timeoutMs` applies to the TUI overlay only.
 * A password is typed in the client's text input, which is NOT masked: the client
 * shows the text and may log it.
 */

import { heredocSegments } from "./command-preview.ts";
import type { OverlayChoice, OverlayConfig, OverlayResult, SudoConfig } from "./gate-overlay.ts";
import { codeBlock, promptMarkdown } from "./host-ui.ts";

export interface SelectUI {
	select?(
		title: string,
		options: string[],
		opts?: { signal?: AbortSignal },
	): Promise<string | undefined>;
	input?(
		title: string,
		placeholder?: string,
		opts?: { signal?: AbortSignal },
	): Promise<string | undefined>;
}

/** Body line for the TUI, where the tool card is visible. `select()` shows `config.command` instead. */
export const COMMAND_HINT = "Review the command in the tool card below.";

/** Syntax this scanner does not follow: such a command is shown as written. */
const UNSPLITTABLE = /\n|<<|\$\(|\$'|`|;;|(^|[\s;&|(])#/;

/** For display: a new line after each `;`, `&&` and `||` that is outside quotes. */
export function commandLines(command: string): string {
	if (UNSPLITTABLE.test(command)) return command;
	// Escapes and quoted strings match first, so a separator inside them is never split.
	return command.replace(
		/(\\.|'[^']*'|"(?:\\.|[^"\\])*")|(;|&&|\|\|)[ \t]*(?=\S)/g,
		(_match, literal: string | undefined, separator: string) => literal ?? `${separator}\n`,
	);
}

function hasOpenQuote(line: string): boolean {
	return /["']/.test(line.replace(/\\.|'[^']*'|"(?:\\.|[^"\\])*"/g, ""));
}

/**
 * `commandLines` for the shell text around a heredoc, one line at a time. On a heredoc line
 * `<<` starts a new line, so the
 * marker stands apart like its closing line. Text with an open quote stays as written.
 */
function shellLines(code: string): string {
	const lines = code.split("\n");
	if (lines.some(hasOpenQuote)) return code;
	return lines
		.map((line) => {
			const at = line.indexOf("<<");
			if (at < 0) return commandLines(line);
			const head = line.slice(0, at);
			if (hasOpenQuote(head)) return line;
			const command = commandLines(head.trimEnd());
			return command ? `${command}\n${line.slice(at)}` : line;
		})
		.join("\n");
}

const MARKER = /[ \t]*<<-?[ \t]*(['"]?)\w+\1/;

/**
 * Drop `<<TAG` and its closing line around each script: the block edges show the same. They
 * stay when the shell still expands the body (unquoted tag with `$`, a backtick or `\`).
 */
function withoutMarkers(segments: ReturnType<typeof heredocSegments>) {
	const out = segments.map((segment) => ({ ...segment }));
	for (const [i, { code, language }] of out.entries()) {
		const before = out[i - 1];
		const after = out[i + 1];
		if (!language || !before || !after) continue;
		const lines = before.code.split("\n");
		const opener = lines.pop() ?? "";
		if (!MARKER.exec(opener)?.[1] && /[$`\\]/.test(code)) continue;
		before.code = [...lines, opener.replace(MARKER, "")].join("\n");
		after.code = after.code.replace(/^[ \t]*\w+[ \t]*(\n|$)/, "");
	}
	return out.filter((segment) => segment.code.trim());
}

/** The command in code blocks; a Python or JS heredoc body gets its own, so it is colored right. */
export function commandBlocks(command: string): string {
	const segments = heredocSegments(command);
	if (segments.length === 1) return codeBlock(commandLines(command), "sh");
	// Every command and script line stays on the card, in order.
	return withoutMarkers(segments)
		.map(({ code, language }) =>
			language ? codeBlock(code, language) : codeBlock(shellLines(code), "sh"),
		)
		.join("\n\n");
}

/** Title and body in a colored block, then the command in its own block. */
function cardMarkdown(config: OverlayConfig, body: string[]): string {
	const text = promptMarkdown([config.title, ...body].join("\n"), config.accent);
	return config.command ? `${text}\n\n${commandBlocks(config.command)}` : text;
}

export async function selectOverlay(
	ui: SelectUI,
	config: OverlayConfig,
	choices: readonly OverlayChoice[],
	approveVals: readonly string[],
): Promise<OverlayResult> {
	if (!ui.select || config.signal?.aborted) return { action: "denied" };
	const input = ui.input?.bind(ui);
	if (config.mode === "sudo" && !input) {
		throw new Error("This prompt needs a text input: run Pi in a terminal. Nothing was done.");
	}

	const body = (config.body ?? []).filter((line) => !config.command || line !== COMMAND_HINT);
	const title = cardMarkdown(config, body);
	const label = await ui.select(
		title,
		choices.map((c) => c.label),
		{ signal: config.signal },
	);
	if (config.signal?.aborted) return { action: "denied" };

	const choice = choices.find((c) => c.label === label)?.value;
	if (choice === undefined) return { action: "denied" };
	if (!approveVals.includes(choice)) return { action: "denied", choice };
	if (config.mode === "sudo" && input) return askPassword(config, choice, input);
	return { action: "approved", choice };
}

/** Same rules as the overlay's password stage: validate, retry, then fail closed. */
async function askPassword(
	config: SudoConfig,
	choice: string,
	input: NonNullable<SelectUI["input"]>,
): Promise<OverlayResult> {
	const maxAttempts = config.maxPasswordAttempts ?? 3;
	const label = config.passwordLabel ?? "Sudo password:";
	for (let attempt = 0; attempt < maxAttempts; attempt++) {
		const retry = attempt ? [`Incorrect password — attempt ${attempt} of ${maxAttempts}`] : [];
		// The command was shown on the Allow/Deny card, so the password card leaves it out.
		const card = { ...config, command: undefined };
		const title = cardMarkdown(card, [...retry, `${label} (NOT masked)`]);
		const typed = await input(title, undefined, { signal: config.signal });
		if (config.signal?.aborted) return { action: "denied" };
		// A cancel and a client without text input (pi-acp) look the same, so say both.
		if (typed === undefined) {
			throw new Error(
				"No value received: the prompt was cancelled, or this client has no text input. Run Pi in a terminal. Nothing was done.",
			);
		}
		if (!typed.trim()) return { action: "denied" };
		const valid = (await config.validatePassword?.(typed, config.signal)) ?? true;
		if (config.signal?.aborted) return { action: "denied" };
		if (valid) return { action: "approved", password: typed, choice };
	}
	return { action: "denied", passwordAttemptsExhausted: true };
}
