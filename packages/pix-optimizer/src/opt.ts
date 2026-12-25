/**
 * opt.ts — the Optimizer settings tab: an interactive overlay that fronts
 * every optimizer tool.
 *
 * caveman / rtk / ponytail each register their own lifecycle hooks but expose
 * an OptimizerHandle (name · values · current() · run()). This overlay
 * renders one SettingsList row per tool:
 *
 *   ↑↓  move between tools
 *   ←→  cycle the selected tool's value (off → level/on → …)
 *   esc close
 *
 * Selecting a value calls the handle's run(), which persists + repaints the
 * shared status cell. There is no text-arg form — the overlay is the only UI.
 */

import { icon } from "@xynogen/pix-pretty/icon-catalog";
import {
	frameModal,
	MIN_MODAL_HEIGHT,
	ModalPager,
	modalOverlayOptions,
	terminalModalHeight,
} from "@xynogen/pix-pretty/modal-frame";
import { type KeybindingsManager, matchesKey } from "@xynogen/pix-pretty/tui";
import { registerPackageSettings } from "@xynogen/pix-runtime";
import type { ExtensionAPI } from "@xynogen/pix-runtime/host";
import type { OptimizerHandle, OptimizerTool } from "./status.ts";
import { toolIcon } from "./status.ts";

/** Fixed render order — matches the status-bar cell. */
const TOOL_ORDER: readonly OptimizerTool[] = ["caveman", "rtk", "ponytail", "ste"];

/** Strip the leading "name [args] — " prefix from a handle's help string. */
function helpSummary(help: string): string {
	const dash = help.indexOf("—");
	return dash === -1 ? help : help.slice(dash + 1).trim();
}

/** Filled / empty bar segment glyphs. */
const BAR_FILLED = "▰";
const BAR_EMPTY = "▱";

/**
 * Render an intensity bar for a tool's current value. One segment per
 * non-"off" step in `values`; segments up to and including the current value's
 * position are filled, the rest empty. "off" → all empty.
 *
 *   ponytail [off,lite,full,ultra]: off=▱▱▱ lite=▰▱▱ full=▰▰▱ ultra=▰▰▰
 *   rtk      [off,on]:               off=▱   on=▰
 *
 * Pure + exported for tests.
 */
export function levelBar(current: string, values: readonly string[]): string {
	const segments = values.length - 1; // exclude "off"
	if (segments < 1) return "";
	const idx = values.indexOf(current); // 0 = off → 0 filled
	const filled = Math.max(0, idx);
	return BAR_FILLED.repeat(filled) + BAR_EMPTY.repeat(segments - filled);
}

/** Plain-text status fallback when there's no custom-UI host (headless/tests). */
export function buildOptHelp(handles: Record<OptimizerTool, OptimizerHandle>): string {
	const lines = TOOL_ORDER.map(
		(n) => `  ${n}: ${handles[n].current()}  — ${helpSummary(handles[n].help)}`,
	);
	return ["pix-optimizer — token tools", "", ...lines].join("\n");
}

export function registerOptCommand(
	pi: ExtensionAPI,
	handles: Record<OptimizerTool, OptimizerHandle>,
): void {
	registerPackageSettings(pi, {
		id: "pix-optimizer",
		label: "Optimizer",
		open: async (ctx) => {
			// SAFETY: Runtime UI supports custom overlays beyond the published command context type.
			const ui = ctx.ui as unknown as {
				theme: {
					fg(c: string, t: string): string;
					bg(c: string, t: string): string;
					bold(t: string): string;
				};
				custom?: <T>(
					f: unknown,
					opts?: {
						overlay?: boolean;
						overlayOptions?: {
							anchor?: string;
							width?: number | `${number}%`;
							maxHeight?: number | `${number}%`;
							margin?: number;
						};
					},
				) => Promise<T>;
				notify(m: string, t?: "info" | "warning" | "error"): void;
			};

			// No custom-UI host (headless/tests) → plain status text.
			if (typeof ui.custom !== "function") {
				ui.notify(buildOptHelp(handles), "info");
				return;
			}

			const nameWidth = Math.max(...TOOL_ORDER.map((n) => n.length));
			// Widest value across all tools, so value columns line up.
			const valueWidth = Math.max(
				...TOOL_ORDER.flatMap((t) => handles[t].values.map((v) => v.length)),
			);

			await ui.custom<null>(
				(
					tui: { requestRender(): void; terminal?: { rows?: number } },
					theme: typeof ui.theme,
					kb: KeybindingsManager,
					done: (v: null) => void,
				) => {
					const guide = (key: string, action: string) =>
						theme.fg("text", key) + theme.fg("muted", ` ${action}`);
					const guideSep = theme.fg("muted", " · ");
					let selected = 0;
					const pager = new ModalPager();

					const cycle = (direction: -1 | 1) => {
						const tool = TOOL_ORDER[selected] as OptimizerTool;
						const values = handles[tool].values;
						const cur = values.indexOf(handles[tool].current());
						const next = (cur + direction + values.length) % values.length;
						// run() applies the value synchronously, then persists async. Catch the
						// async tail so a failed save is reported, not an unhandled rejection.
						void Promise.resolve(handles[tool].run(values[next] ?? "", ctx)).catch(
							(err: unknown) => {
								const message = err instanceof Error ? err.message : String(err);
								ctx.ui.notify(`${tool}: ${message}`, "error");
							},
						);
					};

					const move = (direction: -1 | 1) => {
						selected = (selected + direction + TOOL_ORDER.length) % TOOL_ORDER.length;
						pager.followSelection();
					};

					return {
						render: (width: number) => {
							const rows = TOOL_ORDER.map((tool, i) => {
								const on = handles[tool].current() !== "off";
								const sel = i === selected;
								const cursor = sel ? theme.fg("accent", "→") : " ";
								const glyph = theme.fg(on ? "accent" : "muted", toolIcon(tool));
								const name = theme.fg(
									sel ? "accent" : on ? "text" : "muted",
									tool.padEnd(nameWidth),
								);
								const cur = handles[tool].current();
								const value = theme.fg(on ? "success" : "muted", cur.padEnd(valueWidth));
								const bar = theme.fg(on ? "accent" : "muted", levelBar(cur, handles[tool].values));
								return `${cursor} ${glyph}  ${name}  ${value}  ${bar}`;
							});
							const result = frameModal({
								width,
								maxHeight: terminalModalHeight(tui.terminal?.rows),
								minHeight: MIN_MODAL_HEIGHT,
								header: [theme.fg("accent", theme.bold(`${icon("opt.title")}  Optimizer`)), ""],
								body: rows,
								footer: [
									"",
									theme.fg("dim", helpSummary(handles[TOOL_ORDER[selected] as OptimizerTool].help)),
									"",
									guide("↑↓", "move") +
										guideSep +
										guide("space/enter/←→", "change") +
										guideSep +
										guide("PgUp/PgDn", "inspect") +
										guideSep +
										guide("esc", "close"),
								],
								bodyOffset: pager.bodyOffset,
								selectedBodyLine: pager.selectedLine(selected),
								color: (s) => theme.fg("accent", s),
								bg: (s) => theme.bg("customMessageBg", s),
							});
							pager.sync(result);
							return result.lines;
						},
						invalidate: () => {},
						handleInput: (data: string) => {
							if (pager.handleInput(data, kb)) {
								tui.requestRender();
								return;
							}
							// matchesKey handles both legacy bytes and Kitty CSI-u encodings
							// for letters and special keys alike — raw string compares like
							// `data === "k"` silently fail under the Kitty keyboard protocol.
							if (matchesKey(data, "k") || kb.matches(data, "tui.select.up")) move(-1);
							else if (matchesKey(data, "j") || kb.matches(data, "tui.select.down")) move(1);
							else if (matchesKey(data, "h") || matchesKey(data, "left")) cycle(-1);
							else if (
								matchesKey(data, "l") ||
								matchesKey(data, "right") ||
								matchesKey(data, "space") ||
								kb.matches(data, "tui.select.confirm")
							)
								cycle(1);
							else if (kb.matches(data, "tui.select.cancel") || matchesKey(data, "q")) {
								done(null);
								return;
							} else return;
							tui.requestRender();
						},
					};
				},
				{ overlay: true, overlayOptions: modalOverlayOptions() },
			);
		},
	});
}
