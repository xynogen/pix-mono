import {
	type Color,
	type Component,
	mixColors,
	Text,
	visibleWidth,
	wrapTextWithAnsi,
} from "@earendil-works/pi-tui";
import { FG_RULE, hasAnsi, RST } from "./ansi.ts";
import { MAX_PREVIEW_LINES } from "./config.ts";
import { fadeRowsOf, pluralize } from "./text.ts";
import type { TextComponentCtor, TextComponentLike } from "./types.ts";
import { terminalWidth } from "./utils.ts";

type ResultComponent = {
	render(width: number): readonly string[];
	invalidate(): void;
	handleInput?(data: string): void;
	wantsKeyRelease?: boolean;
};
type FramableComponent = Partial<ResultComponent> & Partial<TextComponentLike>;
type ResultFrameTheme = StatusRuleTheme;

const RESULT_FRAME = Symbol("pix.resultFrame");
type FramedResultComponent = ResultComponent & {
	[RESULT_FRAME]: {
		component: FramableComponent;
		update(theme: ResultFrameTheme, isError: boolean, section: boolean): void;
	};
};

/** Paints a rule line. Callers pass `(s) => theme.fg(status, s)` so the frame
 *  tint follows the active theme (success/error/warning). Default = neutral FG_RULE. */
export type RulePaint = (glyphs: string) => string;

/** Render a full-width solid rule. */
export function rule(w: number, paint?: RulePaint): string {
	const glyphs = "─".repeat(w);
	return paint ? paint(glyphs) : `${FG_RULE}${glyphs}${RST}`;
}

/** Theme slice for {@link fadeRulePaint}. Without `colors`/`style` the rule stays flat. */
export type StatusRuleTheme = {
	fg: (key: "success" | "error", text: string) => string;
	colors?: Readonly<Record<string, Color | undefined>>;
	style?: (text: string, style: { fg: Color }) => string;
};

/**
 * Status-colored rule paint that fades in on the left and out on the right: the last
 * `fadeColumns` cells at each end mix toward the tool background. Themes without color
 * data get the plain `theme.fg(role, …)` rule.
 */
export function fadeRulePaint(
	theme: StatusRuleTheme,
	role: "success" | "error",
	fadeColumns = 8,
): RulePaint {
	return (glyphs) => {
		const cells = [...glyphs];
		const edge = Math.min(fadeColumns, Math.floor(cells.length / 2));
		const fg = theme.colors?.[role];
		const bg = theme.colors?.[role === "error" ? "toolErrorBg" : "toolSuccessBg"];
		if (!fg || !bg || !theme.style || edge < 1) return theme.fg(role, glyphs);
		// Cell i from the edge (0 = outermost) is faintest at the edge, full color past `edge`.
		// Call as a method: Pi's Theme.style reads `this`.
		const cell = (ch: string, i: number) =>
			theme.style?.(ch, { fg: mixColors(fg, bg, 1 - (i + 1) / (edge + 1)) }) ?? ch;
		const left = cells.slice(0, edge).map(cell).join("");
		const right = cells
			.slice(-edge)
			.map((ch, i) => cell(ch, edge - 1 - i))
			.join("");
		return left + theme.fg(role, cells.slice(edge, -edge).join("")) + right;
	};
}

/** Narrow theme for helpers that paint only `muted`. Pi's Theme and FgTheme both fit. */
type MutedTheme = { fg: (key: "muted", text: string) => string };

/** Matches an `=== label ===` separator line (a common shell/echo idiom). */
const SECTION_RE = /^\s*={2,}\s*(.+?)\s*={2,}\s*$/;

/** Fixed dash count before a left-aligned section label. */
const SECTION_RULE_LEAD = 4;

/**
 * If `line` is an `=== label ===` separator, render it as a left-aligned
 * section divider (`──── label ───────────`); otherwise return null. Callers
 * fall back to their normal per-line rendering on null. Fills the full `width`
 * so the divider aligns with the surrounding tool frame. Label and rule both
 * use the muted role — theme-driven, ANSI-safe.
 */
export function sectionRule(line: string, theme: MutedTheme, width: number): string | null {
	const m = SECTION_RE.exec(line);
	if (!m || hasAnsi(line)) return null;
	const label = ` ${m[1]} `;
	const trail = width - SECTION_RULE_LEAD - visibleWidth(label);
	// Label fits → lead rule + trailing fill. Too long to fill → don't force a
	// full-width rule; wrap it snugly with 2 dashes each side (`── long text ──`).
	const [lead, tail] = trail >= 2 ? [SECTION_RULE_LEAD, trail] : [2, 2];
	return theme.fg("muted", `${"─".repeat(lead)}${label}${"─".repeat(tail)}`);
}

/**
 * The tool-result body column: 3 cells, the title column after the 2-cell status icon and a
 * space. Spaces, not a tab, so `Text` rows and raw component rows land in the same column.
 * Plugins never interpolate it: use `bodyLine`, `bodyText`, `bodyBlock`, `bodyRows`,
 * `glyphBody` or `bodyColumn` (`scripts/deps.test.ts` enforces this).
 */
export const BODY_PAD = "   ";

/** Room for content in the body column of a terminal-wide card. */
export const bodyWidth = (): number => Math.max(1, terminalWidth() - BODY_PAD.length);

/**
 * One tool-result body line, aligned under the tool title. With a theme, an `=== label ===`
 * line becomes a full-width section rule; without one the line is kept as is. Other lines go
 * through `paint`. Does not wrap: use it for rows that map 1:1 to source lines (fading
 * previews, pre-styled renderer rows); otherwise use `bodyText`.
 */
export function bodyLine(
	line: string,
	theme?: MutedTheme,
	paint: (line: string) => string = (s) => s,
): string {
	const rule = theme && sectionRule(line, theme, bodyWidth());
	return `${BODY_PAD}${rule ?? paint(line)}`;
}

/** Leading escape codes, then the row's own indent. */
const LEAD = /^((?:\x1b\[[0-9;]*m)*)([ \t]*)/;

/**
 * How far continuation rows hang past a line's own indent: a fixed count, or a function of
 * that indent's width (e.g. `(indent) => (indent ? 2 : 0)` hangs only nested lines).
 */
export type Hang = number | ((indent: number) => number);

/**
 * Wrap `text` to `width`. Each row keeps its own leading indent, so a nested row never
 * wraps back to column 0; continuation rows hang `hang` cells deeper. A color opened on one
 * line carries to the next (`theme.fg("error", "a\nb")` paints both rows).
 */
export function wrapUnderIndent(text: string, width: number, hang: Hang = 0): string[] {
	// An unbounded width splits on `\n` only; pi-tui re-opens the active codes on each line.
	return wrapTextWithAnsi(text, Number.MAX_SAFE_INTEGER).flatMap((line) => {
		const [, codes = "", pad = ""] = LEAD.exec(line) ?? [];
		const rest = codes + line.slice(codes.length + pad.length);
		const indent = visibleWidth(pad);
		const deeper = pad + " ".repeat(typeof hang === "number" ? hang : hang(indent));
		const room = Math.max(10, width - visibleWidth(deeper));
		return wrapTextWithAnsi(rest, room).map((row, i) => (i === 0 ? pad : deeper) + row);
	});
}

/**
 * A whole tool-result body as a string, for `Text` components: every row in the body column,
 * wrapped at terminal width under its own indent. A narrower render width re-wraps without
 * the indent; for a body whose card can be narrower than the terminal use `bodyBlock`.
 */
export function bodyText(text: string, theme: MutedTheme, hang: Hang = 0): string {
	return wrapUnderIndent(text, bodyWidth(), hang)
		.map((row) => (visibleWidth(row) ? bodyLine(row, theme) : row))
		.join("\n");
}

type BodyComponent = { render(width: number): string[]; invalidate(): void };

/**
 * Indent a component into the body column: it renders at the width minus the indent, and
 * every row it returns is indented. Its own wrapping or clipping stays in the column.
 */
export function bodyColumn(inner: {
	render(width: number): readonly string[];
	invalidate(): void;
}): BodyComponent {
	return {
		render: (width) =>
			inner.render(Math.max(1, width - BODY_PAD.length)).map((row) => BODY_PAD + row),
		invalidate: () => inner.invalidate(),
	};
}

/**
 * A whole tool-result body as a component: like `bodyText`, but it wraps at the render width,
 * so it holds at any card width. `hang` indents continuation rows.
 */
export function bodyBlock(text: string, hang: Hang = 0): BodyComponent {
	return bodyRows(() => [text], hang);
}

/**
 * A body built at render time from parts: plain content (put in the body column) or an
 * already-indented `Body` (a `renderDimPreview`, a nested block). Nothing is indented twice
 * and nothing wraps back to column 0. `build` gets the body width (the card width minus the
 * body indent), the room a plain part has.
 */
export function bodyRows(
	build: (bodyWidth: number) => readonly (string | Body | false | null | undefined)[],
	hang: Hang = 0,
): BodyComponent {
	return {
		render: (width) =>
			build(Math.max(1, width - BODY_PAD.length))
				.flatMap((part) => {
					if (!part && part !== "") return [];
					// An indented part already sits in the column: re-wrap it under its own indent.
					if (typeof part !== "string") return wrapUnderIndent(part.text, width, hang);
					return wrapUnderIndent(part, width - BODY_PAD.length, hang).map((row) =>
						visibleWidth(row) ? BODY_PAD + row : row,
					);
				})
				// Full-width rows, like `Text`, so the card background fills the line.
				.map((row) => row + " ".repeat(Math.max(0, width - visibleWidth(row)))),
		invalidate() {},
	};
}

/**
 * A call title that may wrap: `renderTitle` output plus its arguments. Rows after the first
 * hang in the body column under the tool name, not at column 0.
 */
export function titleBlock(title: string, rest = ""): BodyComponent {
	const text = rest ? `${title} ${rest}` : title;
	return {
		render: (width) => wrapUnderIndent(text, width, BODY_PAD.length),
		invalidate() {},
	};
}

/** Content that already sits in the body column, so `bodyRows` keeps it as is. */
export type Body = { readonly text: string };

/** Mark text that already carries the body indent (e.g. a `renderDimPreview`). */
export const indented = (text: string): Body => ({ text });

/**
 * A body led by a status glyph: the glyph (padded to 2 cells) and a space take the first
 * row's indent; every other row sits in the body column under it. `glyph` is painted.
 */
export function glyphBody(glyph: string, text: string): BodyComponent {
	const lead = `${glyph}${" ".repeat(Math.max(1, BODY_PAD.length - visibleWidth(glyph)))}`;
	return {
		render: (width) =>
			wrapUnderIndent(text, width - BODY_PAD.length).map(
				(row, i) => (i === 0 ? lead : BODY_PAD) + row,
			),
		invalidate() {},
	};
}

/** Renderer context slice that knows the user's expand key (Pi's `ToolRenderContext`). */
export type ExpandHintCtx = {
	keyHint?: (keybinding: "app.tools.expand", description: string) => string;
	/** Expanded view: renderers that take this context show every row, no hint. */
	expanded?: boolean;
};

/**
 * `(ctrl+o to expand)` with the user's configured key, styled like Pi's own hint.
 * Without a host `keyHint` (tests, old hosts), the key falls back to `ctrl+o`.
 */
export function expandHint(theme: MutedTheme, ctx?: ExpandHintCtx): string {
	const hint =
		ctx?.keyHint?.("app.tools.expand", "to expand") ?? theme.fg("muted", "ctrl+o to expand");
	return `${theme.fg("muted", "(")}${hint}${theme.fg("muted", ")")}`;
}

/**
 * Muted `… N more <noun>s (ctrl+o to expand)` footer text for a truncated body. Unindented:
 * put it in the body with the rest of the content. `noun` carries its own qualifier
 * (`"more line"`, `"earlier line"`). Pass the renderer context so the hint shows the user's
 * own expand key.
 */
export function moreText(
	count: number,
	noun: string,
	theme: MutedTheme,
	ctx?: ExpandHintCtx,
	plural?: string,
): string {
	return `${theme.fg("muted", `… ${pluralize(count, noun, plural)} `)}${expandHint(theme, ctx)}`;
}

/** `moreText` for lines, as a finished body row (for row-by-row previews). */
export function moreLines(count: number, theme: MutedTheme, ctx?: ExpandHintCtx): string {
	return `${BODY_PAD}${moreText(count, "more line", theme, ctx)}`;
}

/** Decorate completed tool output with status-colored default chrome. */
export function frameToolResult<T extends FramableComponent & { setText(value: string): void }>(
	component: T,
	theme: ResultFrameTheme,
	isError: boolean,
): ResultComponent & { setText(value: string): void; getText?: () => string };
export function frameToolResult(
	component: FramableComponent,
	theme: ResultFrameTheme,
	isError: boolean,
): ResultComponent;
export function frameToolResult(
	component: FramableComponent,
	theme: ResultFrameTheme,
	isError: boolean,
): ResultComponent {
	return decorateToolResult(component, theme, isError, false);
}

/** Decorate explicit expanded/detail sections with solid top and bottom rules. */
export function frameToolSection(
	component: FramableComponent,
	theme: ResultFrameTheme,
	isError: boolean,
): ResultComponent {
	return decorateToolResult(component, theme, isError, true);
}

function decorateToolResult(
	component: FramableComponent,
	theme: ResultFrameTheme,
	isError: boolean,
	section: boolean,
): ResultComponent & Partial<TextComponentLike> {
	const existing = component as Partial<FramedResultComponent>;
	if (existing[RESULT_FRAME]) {
		existing[RESULT_FRAME].update(theme, isError, section);
		return component as ResultComponent;
	}
	let frameTheme = theme;
	let failed = isError;
	let solid = section;
	const framed: FramedResultComponent & Partial<TextComponentLike> = {
		[RESULT_FRAME]: {
			component,
			update(nextTheme, nextError, nextSection) {
				frameTheme = nextTheme;
				failed = nextError;
				solid = nextSection;
			},
		},
		wantsKeyRelease: component.wantsKeyRelease,
		render(width) {
			const paint = fadeRulePaint(frameTheme, failed ? "error" : "success");
			const lines = component.render?.(width) ?? [];
			return solid ? sectionFrame(lines, [], width, paint) : ruleFrame(lines, [], width, paint);
		},
		invalidate() {
			component.invalidate?.();
		},
		handleInput: component.handleInput ? (data) => component.handleInput?.(data) : undefined,
	};
	if (component.setText) framed.setText = (value) => component.setText?.(value);
	if (component.getText) framed.getText = () => component.getText?.() ?? "";
	return framed;
}

/** Remove the result frame while preserving its underlying renderer component. */
export function unframeToolResult<T extends FramableComponent>(component: T): T {
	const framed = component as Partial<FramedResultComponent>;
	return (framed[RESULT_FRAME]?.component ?? component) as T;
}

function isTextComponent(component: Component): component is TextComponentLike {
	return typeof (component as Partial<TextComponentLike>).setText === "function";
}

/** The prior render's text component (unframed) when it has one, else a fresh one. */
export function reuseText(
	last: Component | undefined,
	TextComponent: TextComponentCtor = Text,
): TextComponentLike {
	const prior = last && unframeToolResult(last);
	return prior && isTextComponent(prior) ? prior : new TextComponent("", 0, 0);
}

/**
 * Default completed-tool chrome: unchanged body, full-width solid close, then
 * footer lines. Existing callers inherit this distro-wide presentation.
 */
export function ruleFrame(
	bodyLines: readonly string[],
	footerLines: readonly string[] = [],
	width?: number,
	paint?: RulePaint,
): string[] {
	return [...bodyLines, rule(width ?? terminalWidth(), paint), ...footerLines];
}

/**
 * Command-output body: the first MAX_PREVIEW_LINES rows (all when expanded) with a
 * fading tail and an "… N more" footer. Completed output closes with a status rule;
 * partial output stays unframed. Returns the rows; the caller fills the background.
 */
export function outputBodyRows(
	lines: string[],
	theme: StatusRuleTheme & MutedTheme & Parameters<typeof fadeRowsOf>[1],
	ctx: ExpandHintCtx,
	status: "success" | "error",
	partial: boolean,
): string[] {
	const maxShow = ctx.expanded ? lines.length : MAX_PREVIEW_LINES;
	const footer = lines.length > maxShow ? [moreLines(lines.length - maxShow, theme, ctx)] : [];
	// Fade the last preview rows instead of a hard cut before the "… N more" row.
	const body = fadeRowsOf(
		lines.slice(0, maxShow + 1).map((line) => bodyLine(line, theme)),
		theme,
		maxShow,
	);
	return partial
		? [...body, ...footer]
		: ruleFrame(body, footer, terminalWidth(), fadeRulePaint(theme, status));
}

/** Explicit solid top/bottom frame for sections that need stronger separation. */
export function sectionFrame(
	bodyLines: readonly string[],
	footerLines: readonly string[] = [],
	width?: number,
	paint?: RulePaint,
): string[] {
	const r = rule(width ?? terminalWidth(), paint);
	return [r, ...bodyLines, r, ...footerLines];
}
