import { truncateToWidth, visibleWidth, wrapTextWithAnsi } from "@earendil-works/pi-tui";
import { config } from "@xynogen/pix-runtime/config";
import { prettySection } from "@xynogen/pix-runtime/sections";

import { FG_DIM, FG_RULE, RST } from "./ansi.ts";
import { MAX_PREVIEW_LINES } from "./config.ts";
import { BODY_PAD, bodyLine, bodyWidth, type ExpandHintCtx, expandHint, rule } from "./frame.ts";
import { hlBlock } from "./highlight.ts";
import { icon } from "./icon-catalog.ts";
import { dirIcon, fileColor, fileIcon } from "./icons.ts";
import { lang } from "./lang.ts";
import { type FadeTheme, fadeRowsOf, normalizeLineEndings, pluralize } from "./text.ts";
import type { FgTheme } from "./types.ts";
import { gutterWidth, lineGutter, terminalWidth } from "./utils.ts";

/** Layout controls for {@link renderFileContent}. */
export interface RenderFileContentOptions {
	/** Total render width. Defaults to the live terminal width (`terminalWidth()`). */
	width?: number;
	/**
	 * Wrap over-wide code lines onto continuation rows instead of clipping the
	 * tail with `›`. Off by default (compact preview stays one row per line);
	 * expanded views pass `true` so no source text is hidden.
	 */
	wrapLongLines?: boolean;
	/** Renderer context: the overflow row shows the user's expand key. */
	ctx?: ExpandHintCtx;
}

/** Render syntax-highlighted file content with line numbers. */
export async function renderFileContent(
	content: string,
	filePath: string,
	offset = 1,
	maxLines = MAX_PREVIEW_LINES,
	theme?: FgTheme,
	options: RenderFileContentOptions = {},
): Promise<string> {
	const normalizedContent = normalizeLineEndings(content);
	const lines = normalizedContent.split("\n");
	const total = lines.length;
	const show = lines.slice(0, maxLines);
	const lg = lang(filePath);
	const hl = await hlBlock(show.join("\n"), lg, theme);
	// A cut preview fades its last code rows. Only the code fades; the gutter stays solid.
	const codeRows = show.map((line, i) => hl[i] ?? line);
	const body = theme && total > maxLines ? fadeTail(codeRows, theme) : codeRows;

	// The frame sits in the tool-result body column, under the title, not at column 0.
	const tw = Math.max(1, (options.width ?? terminalWidth()) - BODY_PAD.length);
	const startLine = offset;
	const endLine = startLine + show.length - 1;
	const nw = Math.max(3, String(endLine).length);
	const gw = gutterWidth(nw);
	const cw = Math.max(1, tw - gw);

	const out: string[] = [];
	out.push(BODY_PAD + rule(tw));

	for (let i = 0; i < body.length; i++) {
		const ln = startLine + i;
		const code = body[i] ?? "";
		if (options.wrapLongLines && visibleWidth(code) > cw) {
			// Expanded view: no tail is hidden. First row carries the line number,
			// continuation rows indent under the gutter so the code column aligns.
			const rows = wrapTextWithAnsi(code, cw);
			rows.forEach((rowText, r) => {
				out.push(`${BODY_PAD}${lineGutter(r === 0 ? ln : "", nw)}${rowText}${RST}`);
			});
			continue;
		}
		const display = truncateToWidth(code, cw, `${FG_DIM}›`);
		out.push(`${BODY_PAD}${lineGutter(ln, nw)}${display}${RST}`);
	}

	out.push(BODY_PAD + rule(tw));
	if (total > maxLines) {
		const more = `… ${pluralize(total - maxLines, "more line")} (${total} total) `;
		out.push(
			bodyLine(
				theme
					? `${theme.fg("muted", more)}${expandHint(theme, options.ctx)}`
					: `${FG_DIM}${more}${RST}`,
			),
		);
	}
	return out.join("\n");
}

/** Render bash output with colored exit code and stderr highlighting. */
export function renderBashOutput(
	text: string,
	exitCode: number | null,
	theme?: FgTheme,
): { summary: string; body: string } {
	const isOk = exitCode === 0;
	const statusIcon = icon(isOk ? "ok" : "error");
	const semantic = isOk ? "success" : "error";
	const codeText = exitCode !== null ? `${statusIcon} exit ${exitCode}` : "⚡ killed";
	const codeStr = theme ? theme.fg(exitCode !== null ? semantic : "warning", codeText) : codeText;

	const lines = text.split("\n");
	const maxShow = MAX_PREVIEW_LINES;
	const show = lines.slice(0, maxShow);
	const remaining = lines.length - maxShow;

	let body = show.join("\n");
	if (remaining > 0) {
		body += `\n${FG_DIM}  … ${pluralize(remaining, "more line")}${RST}`;
	}

	return { summary: codeStr, body };
}

/** Render ls output using the configured style (grid or tree), in the body column. */
export function renderTree(
	text: string,
	basePath: string,
	theme?: FgTheme,
	ctx?: ExpandHintCtx,
): string {
	const out =
		config(prettySection).lsStyle === "tree"
			? renderLsTree(text, basePath, theme, ctx)
			: renderLsGrid(text, basePath, theme, ctx);
	return out
		.split("\n")
		.map((row) => bodyLine(row))
		.join("\n");
}

/** Vertical tree view with connectors and icons. */
/** Color a listing entry: dirs use the theme accent, files use their
 *  per-extension hue (fileColor). Pure passthrough without a theme. */
function entryColor(isDir: boolean, name: string, theme?: FgTheme): string {
	if (!theme) return name;
	return isDir ? theme.fg("accent", name) : fileColor(name, name, theme);
}

function renderLsTree(
	text: string,
	_basePath: string,
	theme?: FgTheme,
	ctx?: ExpandHintCtx,
): string {
	const lines = text.trim().split("\n").filter(Boolean);
	if (!lines.length) return `${FG_DIM}(empty directory)${RST}`;

	const out: string[] = [];
	const total = lines.length;
	const max = ctx?.expanded ? total : MAX_PREVIEW_LINES;
	const show = lines.slice(0, max);

	const names = show.map((line) => {
		const entry = line.trim();
		const isDir = entry.endsWith("/");
		const name = isDir ? entry.slice(0, -1) : entry;
		const icon = isDir ? dirIcon(theme) : fileIcon(name, theme);
		return `${icon}${entryColor(isDir, name, theme)}`;
	});
	// A cut preview fades its last entries. Only the names fade; the tree connectors stay solid.
	const body = theme && total > max ? fadeTail(names, theme) : names;
	body.forEach((name, i) => {
		const isLast = i === show.length - 1 && total <= max;
		out.push(`${FG_RULE}${isLast ? "└── " : "├── "}${RST}${name}`);
	});
	if (total > max) {
		out.push(
			`${FG_RULE}└── ${RST}${FG_DIM}… ${pluralize(total - max, "more entry", "more entries")} ${RST}${theme ? expandHint(theme, ctx) : ""}`,
		);
	}

	return out.join("\n");
}

/** Fade the last text rows of an already-cut preview (blank rows take no step). */
function fadeTail(rows: string[], theme: FgTheme): string[] {
	// One sentinel row past the end tells fadeRowsOf the preview was cut.
	return fadeRowsOf([...rows, ""], theme as FadeTheme, rows.length);
}

/** Horizontal grid with icons (like eza/ls). */
function renderLsGrid(
	text: string,
	_basePath: string,
	theme?: FgTheme,
	ctx?: ExpandHintCtx,
): string {
	const lines = text.trim().split("\n").filter(Boolean);
	if (!lines.length) return `${FG_DIM}(empty directory)${RST}`;

	const total = lines.length;
	const max = ctx?.expanded ? total : MAX_PREVIEW_LINES;
	const show = lines.slice(0, max);

	// Build styled cells + measure their visible widths
	const cells: string[] = [];
	const cellWidths: number[] = [];

	for (const raw of show) {
		const entry = raw.trim();
		const isDir = entry.endsWith("/");
		const name = isDir ? entry.slice(0, -1) : entry;
		const icon = isDir ? dirIcon(theme) : fileIcon(name, theme);
		const displayName = entryColor(isDir, name, theme);
		const cell = `${icon}${displayName}`;
		cells.push(cell);
		cellWidths.push(visibleWidth(cell));
	}

	// Layout into columns that fit the terminal width, minus the body indent renderTree adds.
	const tw = bodyWidth();
	const GAP = 3; // spaces between columns
	const rows = layoutGrid(cells, cellWidths, tw, GAP);

	if (theme && total > max) rows.splice(0, Infinity, ...fadeTail(rows, theme));
	if (total > max) {
		rows.push(
			`${FG_DIM}… ${pluralize(total - max, "more entry", "more entries")} ${RST}${theme ? expandHint(theme, ctx) : ""}`,
		);
	}

	return rows.join("\n");
}

/**
 * Lay out styled cells into a grid that fills rows left-to-right,
 * using as many columns as fit within `maxWidth`.
 */
function layoutGrid(cells: string[], widths: number[], maxWidth: number, gap: number): string[] {
	const n = cells.length;
	if (n === 0) return [];

	// Try increasing column counts to find the maximum that fits
	let bestCols = 1;
	for (let cols = 2; cols <= n; cols++) {
		const numRows = Math.ceil(n / cols);
		let totalW = 0;
		let fits = true;
		for (let c = 0; c < cols; c++) {
			// Find max width in this column
			let colW = 0;
			for (let r = 0; r < numRows; r++) {
				const idx = r * cols + c;
				if (idx < n && (widths[idx] ?? 0) > colW) colW = widths[idx] ?? 0;
			}
			totalW += colW + (c < cols - 1 ? gap : 0);
			if (totalW > maxWidth) {
				fits = false;
				break;
			}
		}
		if (fits) bestCols = cols;
		else break;
	}

	const cols = bestCols;
	const numRows = Math.ceil(n / cols);

	// Compute column widths
	const colWidths: number[] = [];
	for (let c = 0; c < cols; c++) {
		let colW = 0;
		for (let r = 0; r < numRows; r++) {
			const idx = r * cols + c;
			if (idx < n && (widths[idx] ?? 0) > colW) colW = widths[idx] ?? 0;
		}
		colWidths.push(colW);
	}

	// Render rows
	const out: string[] = [];
	for (let r = 0; r < numRows; r++) {
		const parts: string[] = [];
		for (let c = 0; c < cols; c++) {
			const idx = r * cols + c;
			if (idx >= n) break;
			const cell = cells[idx] ?? "";
			const w = widths[idx] ?? 0;
			const target = colWidths[c] ?? 0;
			// Pad to column width, except for the last column in a row
			const pad = c < cols - 1 ? " ".repeat(Math.max(0, target - w + gap)) : "";
			parts.push(cell + pad);
		}
		out.push(parts.join(""));
	}

	return out;
}

// ---------------------------------------------------------------------------
// FFF integration (optional) — Fast File Finder with frecency & SIMD search
//
// If @ff-labs/fff-node is installed, find/grep use FFF for speed + frecency.
// If not, falls back to wrapping SDK tools (current behavior).
// ---------------------------------------------------------------------------
