/** render.ts — the `read_env` result card. */

import { bodyRows, frameToolResult, indented, moreText } from "@xynogen/pix-pretty/frame";
import { icon } from "@xynogen/pix-pretty/icon-catalog";
import { renderDimPreview, renderRow } from "@xynogen/pix-pretty/render-row";
import { getTextContent } from "@xynogen/pix-pretty/result";
import { pluralize } from "@xynogen/pix-pretty/text";
import type { ToolRenderResultOptions } from "@xynogen/pix-pretty/tui";
import type { RenderContextLike, ThemeLike, ToolResultLike } from "@xynogen/pix-pretty/types";
import { type CollapseState, tickCollapse } from "@xynogen/pix-runtime/collapse";

export interface ReadEnvDetails {
	action?: string;
	name?: string;
	path?: string;
	revealed?: string[];
	outcome?: string;
	count?: number;
	types?: Record<string, "boolean" | "int" | "float" | "string">;
}

/** Body parts: the typed name list (info), hidden names (read), or the text; then the file. */
function bodyParts(
	result: ToolResultLike,
	details: ReadEnvDetails | undefined,
	names: string[],
	hiddenRead: boolean,
	expanded: boolean,
	theme: ThemeLike,
	renderCtx: RenderContextLike,
) {
	const entries = Object.entries(details?.types ?? {});
	const shown = expanded ? entries : entries.slice(0, 12);
	const list = entries.length
		? [
				...shown.map(
					([name, type]) =>
						`${icon(`data.${type}`)} ${theme.fg("accent", name)}${theme.fg("muted", ` · ${type}`)}`,
				),
				entries.length > shown.length &&
					moreText(entries.length - shown.length, "more variable", theme, renderCtx),
			]
		: hiddenRead && names.length
			? names.map((name) => `${theme.fg("accent", name)}${theme.fg("muted", " · value hidden")}`)
			: [
					indented(
						renderDimPreview(getTextContent(result) || "No env variables loaded.", theme, {
							maxLines: expanded || renderCtx.isError ? Number.MAX_SAFE_INTEGER : 8,
							ctx: renderCtx,
						}),
					),
				];
	return [
		...list,
		details?.path && `${theme.fg("muted", "File · ")}${theme.fg("dim", details.path)}`,
	];
}

export function renderReadEnvResult(
	result: ToolResultLike,
	options: ToolRenderResultOptions,
	theme: ThemeLike,
	renderCtx: RenderContextLike,
) {
	const details = result.details as ReadEnvDetails | undefined;
	const hiddenRead = details?.action === "read" && !renderCtx.isError;
	const names = hiddenRead ? (details?.revealed ?? []) : details?.name ? [details.name] : [];
	const target =
		names.join(", ") || (details?.count !== undefined ? pluralize(details.count, "variable") : "");
	const status = renderCtx.isError
		? "error"
		: details?.outcome && details.outcome !== "approved"
			? "warning"
			: "success";
	const collapsed =
		!options.isPartial &&
		tickCollapse(
			"read_env",
			renderCtx.state as CollapseState,
			renderCtx.invalidate,
			options.expanded,
		);
	// A denied/cancelled outcome keeps its warning once the heading is gone.
	const body = bodyRows(() => [
		status === "warning" && details?.outcome && theme.fg("warning", details.outcome),
		...bodyParts(result, details, names, hiddenRead, options.expanded, theme, renderCtx),
	]);
	const component = {
		render(width: number): readonly string[] {
			// The call row carries the title; the heading only stands in once collapsed hides it.
			if (collapsed)
				return [
					renderRow(
						theme,
						details?.action ? `read_env · ${details.action}` : "read_env",
						target,
						details?.outcome ?? (hiddenRead || details?.name ? "values hidden" : ""),
						status,
						width,
					),
				];
			return body.render(width);
		},
		invalidate() {},
	};
	return options.isPartial || collapsed
		? component
		: frameToolResult(component, theme, renderCtx.isError);
}
