/**
 * pix-pretty/gate-overlay — shared permission dialog component.
 *
 * One component, two modes:
 *   "confirm" — SelectList only. Used by pix-gate (command gating) and pix-ssh
 *               (host confirm when no password is missing).
 *   "sudo"    — SelectList → masked password input. Used by pix-sudo and pix-ssh
 *               (SSH login + remote sudo password entry).
 *
 * Both modes share: rounded modal frame (╭─╮╰─╯), solid bg, accent border,
 * title, body lines, optional countdown. Same visual style as pix-ask.
 *
 * Design goals:
 *   - Pure function — no side effects, no global state.
 *   - Fully unit-testable: inject a mock `ui` to drive inputs deterministically.
 *   - Single source of truth for the overlay look across pix-gate, pix-sudo, and pix-ssh.
 */

import { Input, matchesKey, type SelectItem, SelectList } from "@earendil-works/pi-tui";
import { onAbort } from "@xynogen/pix-runtime/abort";
import {
	frameModal,
	MIN_PERMISSION_MODAL_HEIGHT,
	type ModalPageKeybindings,
	ModalPager,
	modalWidth,
	selectListTheme,
	terminalModalHeight,
} from "./modal-frame.ts";
import { createOverlayLifecycle } from "./overlay-lifecycle.ts";
import { visibleText } from "./sanitize.ts";
import { COMMAND_HINT, type SelectUI, selectOverlay } from "./select-fallback.ts";
import { alignDashLabels } from "./text.ts";
import { type UserPromptOptions, type UserPromptState, withUserPrompt } from "./user-prompt.ts";

export { COMMAND_HINT };

// ── Types ─────────────────────────────────────────────────────────────────────

export type OverlayAction = "approved" | "denied" | "timeout";

export interface OverlayResult {
	action: OverlayAction;
	/** Only present when action === "approved" and mode === "sudo". */
	password?: string;
	/** True when password validation exhausted every allowed attempt (action is "denied"). */
	passwordAttemptsExhausted?: boolean;
	/** Value of the picked choice (absent on timeout or esc). */
	choice?: string;
}

export interface OverlayChoice {
	value: string;
	label: string;
	description: string;
}

interface BaseConfig {
	state?: UserPromptState;
	signal?: AbortSignal;
	/** Accent colour token (e.g. "error", "warning", "accent"). Default "accent". */
	accent?: string;
	/**
	 * Optional leading glyph for the title row, e.g. `icon("lock")`. Kept
	 * separate from `title` so call sites pass a resolved icon and plain text
	 * rather than splicing them together; the overlay renders "<icon> <title>"
	 * in the accent color.
	 */
	icon?: string;
	/** Title shown bold at the top. */
	title: string;
	/** Optional body lines under the title. */
	body?: string[];
	/** The body has its own colors. The caller must run `visibleText` on each line before it colors it. */
	styledBody?: boolean;
	/** Full command under review. Replaces COMMAND_HINT where the host may not show the tool card. */
	command?: string;
	/**
	 * Auto-deny after this many ms of NO user input (dead-man's switch). The
	 * first keypress cancels the timer and the dialog then waits indefinitely.
	 * 0 or omitted = no timer (wait forever). Resolves with action "timeout".
	 */
	timeoutMs?: number;
	/**
	 * Choices shown in the SelectList.
	 * A choice whose value is in approveValue counts as approval.
	 * Default: [{ value:"yes", label:"Allow — proceed" }, { value:"no", label:"Deny — cancel" }]
	 */
	choices?: OverlayChoice[];
	/** Choice value(s) that mean "approved". Default "yes". `OverlayResult.choice` tells them apart. */
	approveValue?: string | readonly string[];
}

export interface ConfirmConfig extends BaseConfig {
	mode: "confirm";
}

export interface SudoConfig extends BaseConfig {
	mode: "sudo";
	/** Label for the password input hint. Default "Sudo password:" */
	passwordLabel?: string;
	/** Validate an entered password without closing the overlay. */
	validatePassword?: (password: string, signal?: AbortSignal) => Promise<boolean>;
	/** Number of validation attempts before closing as exhausted. Default 3. */
	maxPasswordAttempts?: number;
}

export type OverlayConfig = ConfirmConfig | SudoConfig;

// Minimal structural types — no hard dep on a specific Pi context shape.
interface OverlayTheme {
	fg(color: string, text: string): string;
	bg(color: string, text: string): string;
	bold(text: string): string;
}

interface OverlayTui {
	requestRender(): void;
	terminal?: { rows?: number };
}

interface OverlayComponent {
	render(width: number): readonly string[];
	invalidate(): void;
	handleInput(data: string): void;
	focused?: boolean;
}

export interface OverlayUI extends SelectUI {
	custom<T>(
		cb: (
			tui: OverlayTui,
			theme: OverlayTheme,
			kb: unknown,
			done: (v: T) => void,
		) => OverlayComponent,
		opts?: UserPromptOptions,
	): Promise<T | undefined>;
}

// ── Constants ─────────────────────────────────────────────────────────────────

const DEFAULT_CHOICES: OverlayChoice[] = [
	{ value: "yes", label: "Allow — proceed", description: "Proceed" },
	{ value: "no", label: "Deny — cancel", description: "Cancel" },
];

function asPageKeybindings(value: unknown): ModalPageKeybindings | undefined {
	if (!value || typeof value !== "object") return undefined;
	return typeof (value as { matches?: unknown }).matches === "function"
		? (value as ModalPageKeybindings)
		: undefined;
}

// ── Masked input (● per char) ─────────────────────────────────────────────────

class MaskedInput extends Input {
	override render(width: number): string[] {
		const real = this.getValue();
		this.setValue("●".repeat(real.length));
		const lines = super.render(width);
		this.setValue(real);
		return lines;
	}
}

// ── Renderer ──────────────────────────────────────────────────────────────────

interface OverlaySections {
	header: string[];
	body: string[];
	footer: string[];
}

/** Partition inspectable content from pinned approval controls. */
function buildSections(opts: {
	theme: OverlayTheme;
	accent: string;
	config: OverlayConfig;
	stage: "select" | "password";
	selectList: SelectList;
	maskedInput: MaskedInput;
	countdownLine: string | undefined;
	passwordStatus: string | undefined;
	width: number;
}): OverlaySections {
	const {
		theme,
		accent,
		config,
		stage,
		selectList,
		maskedInput,
		countdownLine,
		passwordStatus,
		width,
	} = opts;
	const inner = width - 4; // CHROME = 2 border + 2 padding
	const titleText = config.icon ? `${config.icon} ${config.title}` : config.title;
	const header = [theme.fg(accent, theme.bold(titleText))];
	const body = (config.body ?? []).map((line) => {
		if (line.startsWith("Warning:")) return theme.fg("warning", line);
		if (line.startsWith("(") && line.endsWith(")")) return theme.fg("muted", line);

		const separator = line.indexOf(":");
		if (separator < 1) return theme.fg("text", line);
		const label = line.slice(0, separator + 1);
		const value = line.slice(separator + 1).trimStart();
		const valueColors: Record<string, string> = {
			"Intent:": "text",
			"Command:": "dim",
			"Host:": "accent",
			"Direction:": "warning",
			"From:": "text",
			"To:": "accent",
			"Mode:": "muted",
			"Auth:": "success",
		};
		const valueColor = valueColors[label];
		return valueColor
			? `${theme.fg("dim", label)} ${theme.fg(valueColor, value)}`
			: theme.fg("text", line);
	});
	const footer = [theme.fg("muted", "─".repeat(inner))];

	if (countdownLine !== undefined) footer.push(countdownLine);

	// Select or password stage
	if (stage === "select") {
		footer.push(...selectList.render(inner));
		footer.push("");
		footer.push(theme.fg("muted", "↑↓ choose • ←→/PgUp/PgDn inspect • enter select • esc deny"));
	} else {
		const label = config.mode === "sudo" ? (config.passwordLabel ?? "Sudo password:") : "Password:";
		footer.push(theme.fg("dim", label));
		if (passwordStatus)
			footer.push(
				theme.fg(passwordStatus === "Checking password…" ? "dim" : "error", passwordStatus),
			);
		footer.push(...maskedInput.render(inner));
		footer.push("");
		footer.push(theme.fg("muted", "←→/PgUp/PgDn inspect • enter confirm • esc cancel"));
	}

	return { header, body, footer };
}

// ── Main ──────────────────────────────────────────────────────────────────────

/**
 * Show a permission overlay and resolve the user's decision.
 *
 * @example — gate confirm
 * ```ts
 * const result = await showOverlay(ui, {
 *   mode: "confirm",
 *   icon: icon("warn"),
 *   title: "Dangerous",
 *   body: ["rm -rf /tmp/work"],
 *   accent: "warning",
 *   timeoutMs: 30_000,
 *   choices: [
 *     { value: "yes", label: "Allow — run command", description: "Run the command" },
 *     { value: "no",  label: "Deny — block command", description: "Block the command"        },
 *   ],
 * });
 * ```
 *
 * @example — sudo prompt
 * ```ts
 * const result = await showOverlay(ui, {
 *   mode: "sudo",
 *   icon: icon("lock"),
 *   title: "Root Command Request",
 *   body: ["Intent: install package", "Command: apt install foo"],
 *   accent: "error",
 * });
 * if (result.action === "approved") runWithSudo(cmd, result.password!);
 * ```
 */
export async function showOverlay(ui: OverlayUI, request: OverlayConfig): Promise<OverlayResult> {
	if (request.signal?.aborted) return Promise.resolve({ action: "denied" });
	// Title and body carry model, command and server text.
	const config: OverlayConfig = {
		...request,
		title: visibleText(request.title),
		body: request.styledBody ? request.body : request.body?.map(visibleText),
	};
	const accent = config.accent ?? "accent";
	const choices = config.choices ?? DEFAULT_CHOICES;
	const approveVals = [config.approveValue ?? "yes"].flat();

	const lifecycle = createOverlayLifecycle<OverlayResult>();
	const finish = lifecycle.finish;
	let opened = false;
	try {
		return (
			(await withUserPrompt(
				{ kind: config.mode === "sudo" ? "auth" : "permission", message: config.title },
				(options) =>
					ui.custom<OverlayResult>((tui, theme, kb, done) => {
						opened = true;
						const pageKeybindings = asPageKeybindings(kb);
						type Stage = "select" | "password";
						let stage: Stage = "select";
						const validation = new AbortController();
						let countdownLine: string | undefined;
						let passwordStatus: string | undefined;
						let passwordAttempts = 0;
						let validatingPassword = false;
						const pager = new ModalPager();

						// Dead-man's-switch timer: counts down only while untouched. The
						// first keypress cancels it (user is present → let them decide). If
						// it expires with no input, auto-deny so the agent isn't stuck.
						const timeoutMs = config.timeoutMs ?? 0;
						let remaining = Math.ceil(timeoutMs / 1000);
						let timer: ReturnType<typeof setInterval> | undefined;
						const cancelTimer = () => {
							if (timer) clearInterval(timer);
							timer = undefined;
							countdownLine = undefined;
						};

						// ── components ──────────────────────────────────────────────────
						const selectItems: SelectItem[] = alignDashLabels(
							choices.map((c) => ({ value: c.value, label: c.label, description: c.description })),
						);

						const selectList = new SelectList(
							selectItems,
							selectItems.length,
							selectListTheme(theme, accent),
						);
						const maskedInput = new MaskedInput();

						lifecycle.onCleanup(cancelTimer);
						lifecycle.onCleanup(() => validation.abort());
						lifecycle.bind(done);
						lifecycle.onCleanup(onAbort(config.signal, () => finish({ action: "denied" })));

						// Arm the dead-man's switch (only when a timeout was requested).
						if (!lifecycle.closed && timeoutMs > 0) {
							const urgencyColor = (s: number): string =>
								s <= 5 ? "error" : s <= 15 ? "warning" : "muted";
							const countdownText = (s: number): string => {
								const color = urgencyColor(s);
								const text = `auto-deny in ${s}s`;
								return s <= 5 ? theme.bold(theme.fg(color, text)) : theme.fg(color, text);
							};
							countdownLine = countdownText(remaining);
							timer = setInterval(() => {
								remaining -= 1;
								if (remaining <= 0) {
									finish({ action: "timeout" });
									return;
								}
								countdownLine = countdownText(remaining);
								tui.requestRender();
							}, 1000);
						}

						// ── event wiring ─────────────────────────────────────────────────
						let picked: string | undefined;
						selectList.onSelect = (item) => {
							picked = item.value;
							if (!approveVals.includes(item.value)) {
								finish({ action: "denied", choice: item.value });
							} else if (config.mode === "sudo") {
								stage = "password";
								tui.requestRender();
							} else {
								finish({ action: "approved", choice: item.value });
							}
						};
						selectList.onCancel = () => finish({ action: "denied" });

						maskedInput.onSubmit = async (pw) => {
							if (config.mode !== "sudo" || !config.validatePassword) {
								finish({ action: "approved", password: pw, choice: picked });
								return;
							}
							if (!pw.trim() || validatingPassword) return;

							validatingPassword = true;
							passwordStatus = "Checking password…";
							tui.requestRender();
							let valid: boolean;
							try {
								valid = await config.validatePassword(pw, validation.signal);
							} catch {
								finish({ action: "denied" });
								return;
							}
							if (lifecycle.closed) return;
							validatingPassword = false;
							if (valid) {
								finish({ action: "approved", password: pw, choice: picked });
								return;
							}

							passwordAttempts += 1;
							const maxAttempts = config.maxPasswordAttempts ?? 3;
							if (passwordAttempts >= maxAttempts) {
								// Fail closed: a caller that ignores the flag must not run anything.
								finish({ action: "denied", passwordAttemptsExhausted: true });
								return;
							}
							maskedInput.setValue("");
							passwordStatus = `Incorrect password — attempt ${passwordAttempts} of ${maxAttempts}`;
							tui.requestRender();
						};
						maskedInput.onEscape = () => {
							finish({ action: "denied" });
						};

						// ── component interface ──────────────────────────────────────────
						return {
							render: (w) => {
								const mw = modalWidth(w);
								const sections = buildSections({
									theme,
									accent,
									config,
									stage,
									selectList,
									maskedInput,
									countdownLine,
									passwordStatus,
									width: mw,
								});
								const result = frameModal({
									width: mw,
									maxHeight: terminalModalHeight(tui.terminal?.rows),
									minHeight: MIN_PERMISSION_MODAL_HEIGHT,
									...sections,
									bodyOffset: pager.bodyOffset,
									color: (s) => theme.fg(accent, s),
									bg: (s) => theme.bg("customMessageBg", s),
									fg: (s) => theme.fg("text", s),
									overflowLine: ({ page, totalPages }) =>
										theme.fg("muted", `←→/PgUp/PgDn inspect • ${page}/${totalPages}`),
								});
								pager.sync(result);
								return result.lines;
							},
							invalidate: () => {},
							handleInput: (data) => {
								if (lifecycle.closed) return;
								if (matchesKey(data, "escape")) {
									finish({ action: "denied" });
									return;
								}
								cancelTimer(); // user is present — stop the auto-deny countdown
								if (validatingPassword) return;
								if (pager.handleInput(data, pageKeybindings, true)) {
									tui.requestRender();
									return;
								}
								if (stage === "select") selectList.handleInput(data);
								else maskedInput.handleInput(data);
								tui.requestRender();
							},
						};
					}, options),
				config.state,
				async (result) =>
					opened || result ? result : selectOverlay(ui, config, choices, approveVals),
			)) ?? { action: "denied" }
		);
	} finally {
		lifecycle.dispose();
	}
}
