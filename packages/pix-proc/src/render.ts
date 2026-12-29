/** proc tool card: call header and result body. */

import { commandPreview } from "@xynogen/pix-pretty/command-preview";
import { bodyRows, frameToolResult, indented, moreText } from "@xynogen/pix-pretty/frame";
import {
	hideCollapsedToolCall,
	renderDimPreview,
	renderRow,
	renderTitle,
} from "@xynogen/pix-pretty/render-row";
import { keepSgr, plainLine } from "@xynogen/pix-pretty/sanitize";
import { intentLine } from "@xynogen/pix-pretty/shell-tool";
import { pluralize } from "@xynogen/pix-pretty/text";
import { Text, type Theme } from "@xynogen/pix-pretty/tui";
import type { RenderContextLike, ToolResultLike } from "@xynogen/pix-pretty/types";
import { type CollapseState, tickCollapse } from "@xynogen/pix-runtime/collapse";
import type { ProcResultDetails } from "./actions.ts";
import { processRow } from "./widget.ts";

// proc never reuses lastComponent; Pi's Component lacks setText, so drop it from the context type.
type ProcRenderContext = Omit<RenderContextLike, "lastComponent">;

const clean = (value: string) => plainLine(value).trim();

export function renderProcCall(
	args: { action?: string; command?: string; handle?: string; reason?: string },
	theme: Theme,
	context: ProcRenderContext,
) {
	if (hideCollapsedToolCall(context.state as CollapseState, context.expanded, () => {}))
		return new Text("", 0, 0);
	const target = args.command ?? args.handle ?? "";
	if (!args.command)
		return new Text(
			`${renderTitle(theme, "proc", context, args.action)}${target ? `${theme.fg("muted", " · ")}${theme.fg("dim", target)}` : ""}`,
			0,
			0,
		);
	const intent = keepSgr(intentLine(args.reason));
	const why = intent ? `${theme.fg("muted", " · ")}${theme.fg("accent", intent)}` : "";
	return commandPreview(
		renderTitle(theme, "proc", context, args.action) + why,
		target,
		"bash",
		theme,
		context,
	);
}

/** Body parts below the heading: processes, notes, error, log path, output preview. */
function bodyParts(
	details: ProcResultDetails | undefined,
	fallback: string,
	expanded: boolean,
	width: number,
	theme: Theme,
	context: ProcRenderContext,
) {
	const now = Date.now();
	const processes = details?.processes ?? [];
	const shown = expanded ? processes : processes.slice(0, 6);
	const notes = details?.notes ?? [];
	const noteRole = details?.action === "stop" || details?.action === "rm" ? "muted" : "warning";
	const output =
		details?.output ??
		(processes.length || notes.length || details?.error
			? []
			: (details?.lines ?? fallback.split("\n")));
	return [
		...shown.flatMap((proc) => [
			processRow(proc, now, width, theme),
			theme.fg(
				"muted",
				`${clean(proc.handle)} · pid ${proc.pid} · ${clean(proc.cwd)}${proc.foreign ? " · other agent" : ""}`,
			),
			proc.logError && theme.fg("error", clean(proc.logError)),
		]),
		...notes.map((note) => theme.fg(noteRole, clean(note))),
		details?.error && theme.fg("error", details.error),
		details?.logPath && theme.fg("muted", `Full log · ${clean(details.logPath)}`),
		output.length > 0 &&
			indented(
				renderDimPreview(output.join("\n"), theme, {
					maxLines: expanded ? output.length : 8,
					ctx: context,
				}),
			),
		processes.length > shown.length &&
			moreText(processes.length - shown.length, "more process", theme, context, "more processes"),
	];
}

export function renderProcResult(
	result: ToolResultLike,
	options: { isPartial: boolean; expanded: boolean },
	theme: Theme,
	context: ProcRenderContext,
) {
	const details = result.details as ProcResultDetails | undefined;
	const fallback = result.content
		.flatMap((part) => (part.type === "text" ? [part.text] : []))
		.join("\n");
	const failed = context.isError || details?.ok === false;
	const title = details?.action ? `proc · ${details.action}` : "proc";
	const target = clean(
		details?.error ??
			details?.handle ??
			(details?.action === "list"
				? pluralize(details.processes?.length ?? details.lines.length, "process", "processes")
				: (details?.lines[0] ?? "")),
	);
	const meta = details?.output?.length ? pluralize(details.output.length, "line") : "";
	const collapsed =
		!options.isPartial &&
		tickCollapse("proc", context.state as CollapseState, context.invalidate, options.expanded);
	// The call row shows title and target; the heading only replaces it once collapsed hides it.
	const body = bodyRows((width) =>
		bodyParts(details, fallback, options.expanded, width, theme, context),
	);
	const component = {
		render(width: number): readonly string[] {
			if (collapsed)
				return [renderRow(theme, title, target, meta, failed ? "error" : "success", width)];
			return body.render(width);
		},
		invalidate() {},
	};
	return options.isPartial || collapsed ? component : frameToolResult(component, theme, failed);
}
