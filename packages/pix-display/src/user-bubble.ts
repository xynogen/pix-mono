/**
 * Chat layout: the user's message is a rounded bubble on the right; the agent's text stays on
 * the left. Pi has no hook for user messages, so this wraps the host component's `render`.
 */

import {
	Markdown,
	type MarkdownTheme,
	UserMessageComponent,
	visibleWidth,
} from "@xynogen/pix-pretty/tui";
import { config } from "@xynogen/pix-runtime/config";
import type { ExtensionAPI, ExtensionContext } from "@xynogen/pix-runtime/host";
import { frameLines } from "@xynogen/pix-runtime/modal-frame";
import { wrapMethod } from "@xynogen/pix-runtime/patch";
import { prettySection } from "@xynogen/pix-runtime/sections";

const MAX_SHARE = 0.7;
/** Narrower than this, a bubble wraps too much to read, so Pi's own layout stays. */
const MIN_COLUMNS = 40;
/** Columns between the border and the text. `frameLines` itself gives the one on the left. */
const PADDING_LEFT = 1;
const PADDING_RIGHT = 4;
/** Both borders and both paddings. */
const FRAME_COLUMNS = 2 + PADDING_LEFT + PADDING_RIGHT;
/** Space between the frame and the right edge of the terminal. */
const MARGIN_RIGHT = 2;

let activeTheme: ExtensionContext["ui"]["theme"] | undefined;
/** One body per message: Markdown caches its rows, so a frame does not parse the text again. */
const bodies = new WeakMap<object, Markdown>();

/**
 * A rounded frame around `body` rows, pushed to the right edge of `width`. `body` renders at a
 * given width; the frame fits the longest line of `text`, up to `MAX_SHARE`.
 */
export function bubble(
	body: (width: number) => readonly string[],
	text: string,
	width: number,
	color: (s: string) => string,
): string[] {
	// ponytail: measured on the raw text, so Markdown markup can leave a few spare columns.
	const longest = Math.max(...text.split("\n").map((line) => visibleWidth(line)));
	const outer = Math.min(longest + FRAME_COLUMNS, Math.floor(width * MAX_SHARE));
	const gap = " ".repeat(width - outer - MARGIN_RIGHT);
	// `frameLines` pads the rest: it fills each row up to the right border.
	const lines = [...body(outer - FRAME_COLUMNS)];
	const rows = frameLines({ width: outer, color, lines, wrap: false }).map((row) => gap + row);
	// Square top-right corner: the tail of a chat bubble, pointing at its author.
	// The OSC 133 marks are Pi's shell-integration zone around a message.
	rows[0] = rows[0]?.replace("╮", "┐") ?? "";
	// One blank row above and below, as Pi's own block has.
	return ["\x1b]133;A\x07", ...rows, "\x1b]133;B\x07\x1b]133;C\x07"];
}

export function patchUserMessage(pi: ExtensionAPI): void {
	pi.on("session_start", (_event, ctx) => {
		// A subagent's print/RPC session shares this module; it must not clear the theme.
		if (ctx.mode === "tui") activeTheme = ctx.ui.theme;
	});
	wrapMethod(
		UserMessageComponent.prototype,
		"render",
		(native) =>
			function renderBubble(this: UserMessageComponent, width: number): readonly string[] {
				const text: unknown = Reflect.get(this, "text");
				const markdownTheme = Reflect.get(this, "markdownTheme") as MarkdownTheme | undefined;
				const theme = activeTheme;
				// Read on every frame, so the `/pix` toggle redraws at once. The field checks cover a
				// Pi release that renames them: it keeps its own layout.
				const off = !config(prettySection).userBubble || width < MIN_COLUMNS;
				if (off || typeof text !== "string" || !markdownTheme || !theme) {
					return native.call(this, width);
				}
				// Pi's own child paints a solid block, so the body is rendered again without one.
				const body = bodies.get(this) ?? new Markdown(text, 0, 0, markdownTheme);
				bodies.set(this, body);
				return bubble(
					(inner) => body.render(inner),
					text,
					width,
					(s) => theme.fg("borderAccent", s),
				);
			},
	);
	// Pi invalidates on a theme change; drop the cached body with it.
	wrapMethod(
		UserMessageComponent.prototype,
		"invalidate",
		(native) =>
			function invalidateBubble(this: UserMessageComponent): void {
				bodies.delete(this);
				native.call(this);
			},
	);
}
