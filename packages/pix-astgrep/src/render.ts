/** render.ts — the shared `ast` card: call title per action, one result renderer for all actions. */

import { glyphBody, titleBlock } from "@xynogen/pix-pretty/frame";
import { icon } from "@xynogen/pix-pretty/icon-catalog";
import { hideCollapsedToolCall, renderTitle } from "@xynogen/pix-pretty/render-row";
import { resultCardRenderer } from "@xynogen/pix-pretty/tool-card";
import { Text, type Theme } from "@xynogen/pix-pretty/tui";
import type { RenderContextLike, ThemeLike } from "@xynogen/pix-pretty/types";
import type { CollapseState } from "@xynogen/pix-runtime/collapse";

/** `renderCall` for one action: `rest` builds the dim argument text after the title. */
export function astCall<A>(action: string, rest: (args: A, t: Theme) => string) {
	return (args: unknown, theme: ThemeLike, context: RenderContextLike) => {
		if (hideCollapsedToolCall(context.state as CollapseState, context.expanded, () => {}))
			return new Text("", 0, 0);
		const t = theme as Theme;
		const title = renderTitle(t, "ast", context, action);
		return titleBlock(title, rest(args as A, t));
	};
}

/** `renderResult` for one action: collapsed row, else status glyph and the text output. */
export function astResult(action: string) {
	return resultCardRenderer({
		tool: "ast",
		row: ({ text }) => ({ title: `ast · ${action}`, meta: `${text.split("\n").length} lines` }),
		body: ({ text, isError, theme }) =>
			glyphBody(
				theme.fg(isError ? "error" : "success", icon(isError ? "status.error" : "status.ok")),
				text,
			),
	});
}
