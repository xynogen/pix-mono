/** sudo_run tool card: call header and result body. */

import { commandPreview, unfoldPending } from "@xynogen/pix-pretty/command-preview";
import { bodyText, frameToolResult, reuseText } from "@xynogen/pix-pretty/frame";
import {
	hideCollapsedToolCall,
	renderTitle,
	renderToolError,
} from "@xynogen/pix-pretty/render-row";
import { getTextContent } from "@xynogen/pix-pretty/result";
import {
	fileChangeText,
	gatedCommandMeta,
	intentSuffix,
	renderGatedCommandResult,
} from "@xynogen/pix-pretty/shell-tool";
import type { RenderContextLike, ThemeLike, ToolResultLike } from "@xynogen/pix-pretty/types";
import { fillToolBackground } from "@xynogen/pix-pretty/utils";
import type { CollapseState } from "@xynogen/pix-runtime/collapse";
import type { SudoResultDetails } from "./result.ts";

const SUDO_ERRORS: Record<string, string> = {
	"no-ui": "interactive session required",
	authentication: "authentication failed",
	execution: "failed",
	"no-result": "failed",
};

export function renderSudoCall(
	args: {
		command?: string;
		action?: "command" | "read" | "write" | "edit";
		path?: string;
		content?: string;
		edits?: unknown;
		reason?: string;
	},
	theme: ThemeLike,
	renderCtx: RenderContextLike,
) {
	const text = reuseText(renderCtx.lastComponent);
	if (
		hideCollapsedToolCall(renderCtx.state as CollapseState, renderCtx.expanded, (value) =>
			text.setText(value),
		)
	)
		return text;

	const operation =
		args.action && args.action !== "command"
			? [`${args.action} ${args.path ?? ""}`, renderCtx.isPartial ? fileChangeText(args) : ""]
					.filter(Boolean)
					.join("\n")
			: args.command || "(empty command)";
	const why = intentSuffix(theme, args.reason);
	return commandPreview(
		renderTitle(theme, "sudo", renderCtx) + why,
		operation,
		args.action && args.action !== "command" ? undefined : "bash",
		theme,
		unfoldPending(renderCtx),
	);
}

export function renderSudoResult(
	result: ToolResultLike,
	opt: unknown,
	theme: ThemeLike,
	renderCtx: RenderContextLike,
) {
	const details = result.details as SudoResultDetails | undefined;
	const isPartial = (opt as { isPartial?: boolean } | undefined)?.isPartial === true;

	if (details?._type !== "sudoResult") {
		const text = reuseText(renderCtx.lastComponent);
		if (renderCtx.isError) {
			text.setText(renderToolError(getTextContent(result) || "Error", theme));
		} else {
			text.setText(
				fillToolBackground(bodyText(theme.fg("muted", getTextContent(result) || "done"), theme)),
			);
		}
		return isPartial ? text : frameToolResult(text, theme, renderCtx.isError);
	}

	return renderGatedCommandResult(
		result,
		details,
		{ name: "sudo", target: "", meta: gatedCommandMeta(details, SUDO_ERRORS) },
		isPartial,
		theme,
		renderCtx,
	);
}
