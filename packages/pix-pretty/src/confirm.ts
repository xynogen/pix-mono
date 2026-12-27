/**
 * pix-pretty/confirm — reusable Yes/No confirmation overlay.
 *
 * Rounded modal frame (╭─╮╰─╯), solid bg, accent border — same visual style
 * as gate-overlay and pix-ask. Returns true on confirm, false on deny/timeout.
 */

import { type KeybindingsManager, type SelectItem, SelectList } from "@earendil-works/pi-tui";
import {
	frameModal,
	MIN_PERMISSION_MODAL_HEIGHT,
	ModalPager,
	modalWidth,
	selectListTheme,
	terminalModalHeight,
} from "./modal-frame.ts";
import { createOverlayLifecycle } from "./overlay-lifecycle.ts";
import { type SelectUI, selectOverlay } from "./select-fallback.ts";
import { alignDashLabels } from "./text.ts";
import { type UserPromptOptions, type UserPromptState, withUserPrompt } from "./user-prompt.ts";

// Minimal structural type for the `ctx.ui.custom` host call.
interface CustomTheme {
	fg(color: string, text: string): string;
	bg(color: string, text: string): string;
	bold(text: string): string;
}

interface CustomComponent {
	render(width: number): readonly string[];
	invalidate(): void;
	handleInput(data: string): void;
	focused?: boolean;
}

export interface ConfirmUI extends SelectUI {
	custom<T>(
		cb: (
			tui: { requestRender(): void; terminal?: { rows?: number } },
			theme: CustomTheme,
			kb: KeybindingsManager,
			done: (v: T) => void,
		) => CustomComponent,
		opts?: UserPromptOptions,
	): Promise<T | undefined>;
}

export interface ConfirmOptions {
	state?: UserPromptState;
	/** Optional leading glyph for the title row, e.g. `icon("update")`. Rendered
	 *  as "<icon> <title>" so callers pass a resolved icon + plain text. */
	icon?: string;
	/** Title shown bold at the top (e.g. "Update Pi & extensions?"). */
	title: string;
	/** Optional body lines rendered under the title. */
	body?: string[];
	/** Label for the confirm choice. Default "Allow — proceed". */
	confirmLabel?: string;
	/** Label for the deny choice. Default "Deny — cancel". */
	denyLabel?: string;
	/** Accent colour for border + selection. Default "accent". */
	accent?: string;
	/** Auto-cancel after this many ms (0 disables). Default 0. */
	timeoutMs?: number;
}

const SECOND_MS = 1000;
const COUNTDOWN_WARN_S = 5;

/**
 * Show a Yes/No overlay. Resolves true on confirm, false otherwise.
 */
export async function confirmOverlay(ui: ConfirmUI, opts: ConfirmOptions): Promise<boolean> {
	const accent = opts.accent ?? "accent";
	const timeoutMs = opts.timeoutMs ?? 0;

	const lifecycle = createOverlayLifecycle<boolean>();
	const finish = lifecycle.finish;
	let opened = false;
	try {
		const timer = timeoutMs > 0 ? setTimeout(() => finish(false), timeoutMs) : undefined;
		lifecycle.onCleanup(() => clearTimeout(timer));
		return (
			(await withUserPrompt(
				{ kind: "permission", message: opts.title },
				(options) =>
					ui.custom<boolean>((tui, theme, kb, done) => {
						opened = true;
						let ticker: ReturnType<typeof setInterval> | undefined;
						let countdownLine: string | undefined;
						const pager = new ModalPager();
						lifecycle.onCleanup(() => clearInterval(ticker));
						lifecycle.bind(done);

						const choices: SelectItem[] = alignDashLabels([
							{
								value: "yes",
								label: opts.confirmLabel ?? "Allow — proceed",
								description: "Proceed",
							},
							{
								value: "no",
								label: opts.denyLabel ?? "Deny — cancel",
								description: "Cancel",
							},
						]);

						const selectList = new SelectList(
							choices,
							choices.length,
							selectListTheme(theme, accent),
						);

						selectList.onSelect = (item) => finish(item.value === "yes");
						selectList.onCancel = () => finish(false);
						if (!lifecycle.closed && timeoutMs > 0) {
							const deadlineMs = Date.now() + timeoutMs;
							const updateCountdown = () => {
								const remaining = Math.max(0, Math.ceil((deadlineMs - Date.now()) / SECOND_MS));
								countdownLine =
									theme.fg("muted", "Auto-cancel in ") +
									theme.fg(remaining <= COUNTDOWN_WARN_S ? accent : "muted", `${remaining}s`);
							};
							updateCountdown();
							ticker = setInterval(() => {
								updateCountdown();
								tui.requestRender();
							}, SECOND_MS);
						}

						return {
							render: (w: number) => {
								const mw = modalWidth(w);
								const inner = mw - 4;
								const footer = [theme.fg("muted", "─".repeat(inner))];
								if (countdownLine !== undefined) footer.push(countdownLine);
								footer.push(...selectList.render(inner));
								footer.push("");
								footer.push(
									theme.fg("muted", "↑↓ choose • ←→/PgUp/PgDn inspect • enter select • esc cancel"),
								);

								const result = frameModal({
									width: mw,
									maxHeight: terminalModalHeight(tui.terminal?.rows),
									minHeight: MIN_PERMISSION_MODAL_HEIGHT,
									header: [
										theme.fg(
											accent,
											theme.bold(opts.icon ? `${opts.icon} ${opts.title}` : opts.title),
										),
									],
									body: (opts.body ?? []).map((line) => theme.fg("text", line)),
									footer,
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
							handleInput: (data: string) => {
								if (lifecycle.closed) return;
								if (pager.handleInput(data, kb, true)) {
									tui.requestRender();
									return;
								}
								selectList.handleInput(data);
								tui.requestRender();
							},
						};
					}, options),
				opts.state,
				async (result) => {
					if (opened || result !== undefined) return result;
					const choices = [
						{ value: "yes", label: opts.confirmLabel ?? "Allow — proceed", description: "Proceed" },
						{ value: "no", label: opts.denyLabel ?? "Deny — cancel", description: "Cancel" },
					];
					const picked = await selectOverlay(ui, { ...opts, mode: "confirm" }, choices, ["yes"]);
					return picked.action === "approved";
				},
			)) ?? false
		);
	} finally {
		lifecycle.dispose();
	}
}
