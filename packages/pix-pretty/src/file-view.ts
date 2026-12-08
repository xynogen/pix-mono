/**
 * file-view — result bodies for file reads, writes and edits, shared by every tool that
 * touches files (read, and the file actions of ssh_run / sudo_run).
 */

import { createHash } from "@xynogen/pix-runtime/crypto";
import type { FileView } from "@xynogen/pix-runtime/files";
import { MAX_PREVIEW_LINES, MAX_RENDER_LINES } from "./config.ts";
import { parseDiff } from "./diff.ts";
import { diffThemeCacheKey, renderSplit, resolveDiffColors } from "./diff-render.ts";
import { bodyLine, bodyText, fadeRulePaint, ruleFrame } from "./frame.ts";
import { lang } from "./lang.ts";
import { renderFileContent } from "./renderers.ts";
import type { RenderContextLike, TextComponentLike, ThemeLike } from "./types.ts";
import { fillToolBackground, terminalWidth } from "./utils.ts";

/** Theme roles the highlighted body depends on; a change re-renders the cached body. */
export const SYNTAX_ROLES = [
	"syntaxKeyword",
	"syntaxFunction",
	"syntaxVariable",
	"syntaxString",
	"syntaxNumber",
	"syntaxType",
	"syntaxOperator",
	"syntaxPunctuation",
	"syntaxComment",
] as const;

export type FileBody = { filePath: string; content: string; offset: number; lineCount: number };

/** File body: highlighted lines in a status-ruled frame (async, cached in state). */
export function renderFileBody(
	d: FileBody,
	text: TextComponentLike,
	theme: ThemeLike,
	renderCtx: RenderContextLike,
	isPartial: boolean,
): void {
	const themeKey = ["muted", "success", ...SYNTAX_ROLES]
		.map((role) => theme.fg(role, "sample"))
		.join("|");
	const contentKey = createHash("sha256").update(d.content).digest("hex");
	const key = JSON.stringify([
		d.filePath,
		d.offset,
		d.lineCount,
		process.stdout.columns ?? 80,
		renderCtx.expanded,
		isPartial,
		themeKey,
		contentKey,
	]);
	// One framed shape; rules follow status color. The line count lives in the
	// collapsed row — no floating "N lines" header above the frame.
	const paint = fadeRulePaint(theme, "success");
	const frame = (rows: string[]) =>
		fillToolBackground((isPartial ? rows : ruleFrame(rows, [], undefined, paint)).join("\n"));
	const loading = frame([bodyText(theme.fg("muted", "reading…"), theme)]);
	if (renderCtx.state._rk !== key) {
		renderCtx.state._rk = key;
		renderCtx.state._rt = loading;
		renderFileContent(
			d.content,
			d.filePath,
			d.offset,
			renderCtx.expanded ? d.lineCount : MAX_PREVIEW_LINES,
			theme,
			// Expanded view wraps long lines so no source tail is hidden behind ›.
			{ wrapLongLines: renderCtx.expanded, ctx: renderCtx },
		)
			.then((rendered: string) => {
				if (renderCtx.state._rk !== key) return;
				renderCtx.state._rt = frame(rendered.split("\n"));
				renderCtx.invalidate();
			})
			.catch(() => {});
	}
	text.setText(renderCtx.state._rt ?? loading);
}

/** Edit body: one split diff per applied operation (async, cached in state). */
function renderEditBody(
	view: FileView,
	text: TextComponentLike,
	theme: ThemeLike,
	renderCtx: RenderContextLike,
): void {
	const ops = view.ops ?? [];
	const key = JSON.stringify([
		view.path,
		ops.map((o) => [o.editLine, o.oldText.length, o.newText.length]),
		diffThemeCacheKey(theme),
		terminalWidth(),
	]);
	const pending = bodyText(theme.fg("muted", "rendering diff…"), theme);
	if (renderCtx.state._evk !== key) {
		renderCtx.state._evk = key;
		renderCtx.state._evt = pending;
		const colors = resolveDiffColors(theme);
		const language = lang(view.path);
		Promise.all(
			ops.map((o) =>
				renderSplit(
					parseDiff(o.oldText, o.newText, 3, o.editLine),
					language,
					MAX_RENDER_LINES,
					colors,
				),
			),
		)
			.then((rendered) => {
				if (renderCtx.state._evk !== key) return;
				renderCtx.state._evt = rendered.join(`\n${bodyLine(theme.fg("muted", "···"), theme)}\n`);
				renderCtx.invalidate();
			})
			.catch(() => {
				if (renderCtx.state._evk !== key) return;
				renderCtx.state._evt = bodyText(`${ops.length} edits`, theme);
				renderCtx.invalidate();
			});
	}
	text.setText(renderCtx.state._evt ?? pending);
}

/** Body for a file action's view. Returns "framed" when the body drew its own frame. */
export function renderFileView(
	view: FileView,
	text: TextComponentLike,
	theme: ThemeLike,
	renderCtx: RenderContextLike,
	isPartial: boolean,
): "framed" | undefined {
	if (view.action === "edit") {
		renderEditBody(view, text, theme, renderCtx);
		return undefined;
	}
	const content = view.content ?? "";
	if (!content) {
		text.setText(
			fillToolBackground(
				bodyText(theme.fg("muted", view.action === "write" ? "empty file" : "empty"), theme),
			),
		);
		return undefined;
	}
	renderFileBody(
		{
			filePath: view.path,
			content,
			offset: view.offset ?? 1,
			lineCount: view.lineCount ?? content.split("\n").length,
		},
		text,
		theme,
		renderCtx,
		isPartial,
	);
	return "framed";
}

/** Collapsed-row summary for a file view. */
export function fileViewSummary(view: FileView): string {
	if (view.action === "edit") return `${view.ops?.length ?? 0} edits`;
	const lines = view.lineCount ?? (view.content ? view.content.split("\n").length : 0);
	return view.action === "write" ? `wrote ${lines} lines` : `${lines} lines`;
}
