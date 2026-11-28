import { resolveBaseBackground } from "@xynogen/pix-pretty/ansi";
import { commandPreview } from "@xynogen/pix-pretty/command-preview";
import { MAX_PREVIEW_LINES } from "@xynogen/pix-pretty/config";
import {
	bodyText,
	bodyWidth,
	frameToolResult,
	moreText,
	reuseText,
} from "@xynogen/pix-pretty/frame";
import { icon } from "@xynogen/pix-pretty/icon-catalog";
import {
	dotJoin,
	hideCollapsedToolCall,
	padIcon,
	renderCollapsed,
	renderTitle,
} from "@xynogen/pix-pretty/render-row";
import { getTextContent } from "@xynogen/pix-pretty/result";
import {
	type FadeTheme,
	fadePaint,
	fadeRowsOf,
	fadeText,
	pluralize,
} from "@xynogen/pix-pretty/text";
import {
	type Component,
	Text,
	type ToolRenderResultOptions,
	visibleWidth,
} from "@xynogen/pix-pretty/tui";
import type { ThemeLike } from "@xynogen/pix-pretty/types";
import { formatJson, terminalWidth, viewportTextConstructor } from "@xynogen/pix-pretty/utils";
import { formatMs } from "@xynogen/pix-pretty/widget-format";
import { type CollapseState, tickCollapse } from "@xynogen/pix-runtime/collapse";
import type { AgentToolResult, ToolDefinition } from "@xynogen/pix-runtime/host";

type Call = {
	id: string;
	name: string;
	args: string;
	status: "running" | "ok" | "error" | "cancelled";
	durationMs?: number;
	error?: string;
	cost?: number;
	result?: AgentToolResult<unknown> & { isError?: boolean; structuredContent?: unknown };
};
type Details = { calls?: Call[]; fullOutputPath?: string };
type Renderers = Pick<ToolDefinition, "renderCall" | "renderResult" | "renderShell">;

/**
 * One child-call row: `<status> <tool> <args> · <time> · <cost>`. Collapsed, the args fill
 * `width` and fade out at the edge instead of a fixed cut; expanded, they wrap in full.
 */
export function compactRow(
	call: Pick<Call, "name" | "args" | "status" | "durationMs" | "cost">,
	theme: Pick<ThemeLike, "fg"> | Parameters<NonNullable<ToolDefinition["renderCall"]>>[1],
	expanded = false,
	width = terminalWidth(),
) {
	const [key, role] = {
		ok: ["status.ok", "success"],
		error: ["status.error", "error"],
		running: ["status.running", "warning"],
		cancelled: ["status.blocked", "muted"],
	}[call.status] as [Parameters<typeof icon>[0], "success" | "error" | "warning" | "muted"];
	const title = `${theme.fg(role, padIcon(icon(key)))} ${theme.fg("toolTitle", call.name)}`;
	const meta = dotJoin(
		[
			call.durationMs === undefined ? "" : theme.fg("muted", formatMs(call.durationMs)),
			call.cost ? theme.fg("muted", costText(call.cost)) : "",
		],
		(text) => theme.fg("muted", text),
	);
	const tail = meta ? `${theme.fg("muted", " · ")}${meta}` : "";
	const room = width - visibleWidth(title) - visibleWidth(tail) - 1;
	const args = expanded
		? theme.fg("dim", call.args)
		: call.args && room > 0
			? fadeText(call.args, room, fadePaint(theme as FadeTheme))
			: "";
	return `${title}${args ? ` ${args}` : ""}${tail}`;
}

export function compactRenderers(
	name: string,
	native: Renderers | undefined,
	duration: (id: string) => number | undefined,
): Renderers {
	return {
		renderShell: "self",
		renderCall(args, theme, ctx) {
			if (ctx.expanded && native?.renderCall) {
				const component = native.renderCall(args, theme, {
					...ctx,
					lastComponent: ctx.state.compactCall,
				});
				ctx.state.compactCall = component;
				return component;
			}
			return new Text(
				ctx.isPartial || ctx.expanded
					? compactRow(
							{
								name,
								args: JSON.stringify(args) ?? "",
								status: ctx.isPartial ? "running" : ctx.isError ? "error" : "ok",
							},
							theme,
							ctx.expanded,
						)
					: "",
				0,
				0,
			);
		},
		renderResult(result, options, theme, ctx) {
			if (options.expanded) {
				if (native?.renderResult) {
					const component = native.renderResult(result, options, theme, {
						...ctx,
						lastComponent: ctx.state.compactResult,
					});
					ctx.state.compactResult = component;
					return component;
				}
				const text = new Text(bodyText(getTextContent(result), theme), 0, 0);
				return options.isPartial ? text : frameToolResult(text, theme, ctx.isError);
			}
			ctx.state.compactDuration = duration(ctx.toolCallId) ?? ctx.state.compactDuration;
			return new Text(
				options.isPartial
					? ""
					: compactRow(
							{
								name,
								args: JSON.stringify(ctx.args) ?? "",
								status: ctx.isError ? "error" : "ok",
								durationMs: ctx.state.compactDuration,
							},
							theme,
						),
				0,
				0,
			);
		},
	};
}
type State = CollapseState & Record<string, unknown>;
type Context = {
	state: State;
	expanded: boolean;
	isError?: boolean;
	isPartial?: boolean;
	executionStarted?: boolean;
	invalidate: () => void;
	lastComponent?: Component;
	/** Host-recorded execution time (Pi >= 1.1). */
	durationMs?: number;
	keyHint?: (keybinding: "app.tools.expand", description: string) => string;
};
const PreviewText = viewportTextConstructor(Text);
const costText = (cost: number) => `$${cost >= 0.01 ? cost.toFixed(2) : cost.toPrecision(2)}`;

// ponytail: JSON.parse validates the block first. Color JSON tokens directly,
// so long strings do not need the general highlighter's backtracking guard.
function highlightJson(text: string, theme: ThemeLike): string {
	return text.replace(
		/"(?:\\[\s\S]|[^"\\])*"|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?|\b(?:true|false|null)\b|[{}[\],:]/g,
		(token, offset: number) => {
			const role = token.startsWith('"')
				? /^\s*:/.test(text.slice(offset + token.length))
					? "syntaxVariable"
					: "syntaxString"
				: /^[\d-]/.test(token)
					? "syntaxNumber"
					: /^(true|false|null)$/.test(token)
						? "syntaxKeyword"
						: "syntaxPunctuation";
			return theme.fg(role, token);
		},
	);
}

export function renderCall(args: { code?: string }, theme: ThemeLike, ctx: Context) {
	resolveBaseBackground(theme);
	const text = new PreviewText();
	if (hideCollapsedToolCall(ctx.state, ctx.expanded, (value) => text.setText(value))) return text;
	const code = typeof args.code === "string" ? args.code : "[invalid arg]";
	const total = ctx.state.codemodeTotal;
	return commandPreview(
		dotJoin([
			renderTitle(theme, "codemode", ctx),
			typeof total === "string" && total ? theme.fg("muted", total) : "",
		]),
		code,
		"javascript",
		theme,
		ctx.state,
		ctx.invalidate,
		ctx.expanded,
		3,
		ctx,
	);
}

function output(result: AgentToolResult<Details>) {
	let wallTime: number | undefined;
	let failed = false;
	const blocks = result.content.map((block, index) => {
		if (block.type !== "text") return { text: `[image: ${block.mimeType}]`, json: false };
		let text = block.text;
		if (index === 0) {
			// ponytail: parse the current host header. Unknown headers remain unchanged.
			const header = /^Script (completed|failed)\nWall time ([\d.]+) seconds\nOutput:\n/.exec(text);
			if (header) {
				wallTime = Number(header[2]);
				failed = header[1] === "failed";
				text = text.slice(header[0].length);
			}
		}
		let json = false;
		if (/^[[{]/.test(text.trimStart())) {
			try {
				const value = JSON.parse(text);
				// ponytail: unwrap only the native command envelope. Unknown fields and batch wrappers stay JSON.
				if (
					value !== null &&
					!Array.isArray(value) &&
					typeof value.output === "string" &&
					typeof value.truncated === "boolean" &&
					Number.isSafeInteger(value.exit_code) &&
					typeof value.wall_time_seconds === "number" &&
					Number.isFinite(value.wall_time_seconds) &&
					value.wall_time_seconds >= 0 &&
					(value.full_output_path === undefined || typeof value.full_output_path === "string") &&
					Object.keys(value).every((key) =>
						["output", "truncated", "exit_code", "wall_time_seconds", "full_output_path"].includes(
							key,
						),
					)
				) {
					failed ||= value.exit_code !== 0;
					return {
						text: value.output,
						json: false,
						metadata: dotJoin([
							`exit ${value.exit_code}`,
							`command ${formatMs(value.wall_time_seconds * 1000)}`,
							`truncated: ${value.truncated}`,
						]),
						fullOutputPath: value.full_output_path as string | undefined,
					};
				}
				json = true;
				text = formatJson(text, { maxLines: Number.MAX_SAFE_INTEGER });
			} catch {
				// Preserve incomplete JSON and ordinary text exactly.
			}
		}
		return { text, json };
	});
	return { blocks, wallTime, failed };
}

type OutputBlock = ReturnType<typeof output>["blocks"][number];

/** One collapsed row: tool names with counts, then call/line/time/cost totals. */
function collapsedRow(
	calls: Call[],
	lineCount: number,
	wall: string,
	cost: number,
	theme: ThemeLike,
) {
	const counts = new Map<string, number>();
	for (const call of calls) counts.set(call.name, (counts.get(call.name) ?? 0) + 1);
	const names = [...counts].map(([name, count]) => (count > 1 ? `${name} ×${count}` : name));
	const totals = dotJoin([
		pluralize(calls.length, "call"),
		pluralize(lineCount, "line"),
		wall,
		cost ? costText(cost) : "",
	]);
	return new Text(renderCollapsed(theme, "codemode", dotJoin(names), totals), 0, 0);
}

/** Nesting inside the body column: a call row one step in, its output under the call name. */
const CALL = " ";
const CALL_OUTPUT = `${CALL}   `;

/** Rows for the nested tool calls, relative to the body column; expanded calls also show their
 * output. Returns the blocks already shown, so script output can skip duplicates. */
function callRows(calls: Call[], expanded: boolean, theme: ThemeLike) {
	const rows: string[] = [];
	const nestedTexts: OutputBlock[] = [];
	const shown = expanded ? calls : calls.slice(-8);
	if (shown.length < calls.length)
		rows.push(`${CALL}${theme.fg("muted", `… +${calls.length - shown.length} earlier calls`)}`);
	for (const call of shown) {
		rows.push(`${CALL}${compactRow(call, theme, expanded, bodyWidth() - CALL.length)}`);
		if (expanded && call.result) {
			const nestedOutput = output(
				(call.name === "bash" || call.name === "powershell") && call.result.structuredContent
					? {
							content: [{ type: "text", text: JSON.stringify(call.result.structuredContent) }],
							details: {},
						}
					: (call.result as AgentToolResult<Details>),
			);
			const color = call.result.isError ? "error" : "toolOutput";
			for (const block of nestedOutput.blocks) {
				nestedTexts.push(block);
				for (const line of block.text.split("\n"))
					rows.push(`${CALL_OUTPUT}${theme.fg(color, line)}`);
				if (block.metadata) rows.push(`${CALL_OUTPUT}${theme.fg("muted", block.metadata)}`);
				if (block.fullOutputPath)
					rows.push(`${CALL_OUTPUT}${theme.fg("muted", `Full output: ${block.fullOutputPath}`)}`);
			}
		}
		if (expanded && call.error && !call.result) {
			for (const errLine of call.error.split("\n"))
				rows.push(`${CALL_OUTPUT}${theme.fg("error", errLine)}`);
		}
	}
	return { rows, nestedTexts };
}

/** Script output rows. Blocks already shown under a nested call are skipped once each. */
function scriptRows(
	blocks: OutputBlock[],
	nestedTexts: OutputBlock[],
	calls: Call[],
	compactPreview: boolean,
	theme: ThemeLike,
): string[] {
	// ponytail: hide duplicate script output only in successful child-result previews. Expansion keeps every block.
	const scriptBlocks = blocks.filter((block) => {
		if (compactPreview) return false;
		const index = nestedTexts.findIndex(
			(nested) =>
				nested.text === block.text &&
				nested.metadata === block.metadata &&
				nested.fullOutputPath === block.fullOutputPath,
		);
		if (!block.text || index < 0) return true;
		nestedTexts.splice(index, 1);
		return false;
	});
	const rows: string[] = [];
	if (calls.some((call) => call.result) && scriptBlocks.some((block) => block.text))
		rows.push(theme.fg("muted", "Script output"));
	for (const block of scriptBlocks) {
		if (!block.text && !block.metadata) continue;
		if (block.json) rows.push(...highlightJson(block.text, theme).split("\n"));
		else {
			let errorBlock = false;
			for (const line of block.text.split("\n")) {
				errorBlock ||= line.startsWith("Script error:");
				rows.push(theme.fg(errorBlock ? "error" : "toolOutput", line));
			}
		}
		if (block.metadata) rows.push(theme.fg("muted", block.metadata));
		if (block.fullOutputPath) rows.push(theme.fg("muted", `Full output: ${block.fullOutputPath}`));
	}
	return rows;
}

export function renderResult(
	result: AgentToolResult<Details>,
	options: ToolRenderResultOptions,
	theme: ThemeLike,
	ctx: Context,
) {
	resolveBaseBackground(theme);
	const calls = result.details?.calls ?? [];
	const display = output(result);
	const isError =
		ctx.isError === true ||
		display.failed ||
		display.blocks.some((b) => /^Script error:/m.test(b.text));
	if (isError) {
		if (ctx.state.timer) clearTimeout(ctx.state.timer);
		ctx.state.timer = undefined;
		ctx.state.collapsed = false;
	}
	const lineCount = display.blocks.reduce(
		(sum, b) => sum + (b.text ? b.text.split("\n").length : 0),
		0,
	);
	const cost = calls.reduce((sum, call) => sum + (call.cost ?? 0), 0);
	// Host duration wins; the parsed "Wall time" header covers older hosts.
	const wallMs =
		ctx.durationMs ?? (display.wallTime === undefined ? undefined : display.wallTime * 1000);
	const wall = wallMs === undefined ? "" : formatMs(wallMs);
	// ponytail: the call header lives in renderCall. Pass totals through shared state, then redraw once.
	const total = dotJoin([wall, cost ? costText(cost) : ""]);
	if (!options.isPartial && (ctx.state.codemodeTotal ?? "") !== total) {
		ctx.state.codemodeTotal = total;
		void Promise.resolve().then(ctx.invalidate);
	}
	if (
		!options.isPartial &&
		!isError &&
		tickCollapse("codemode", ctx.state, ctx.invalidate, options.expanded)
	)
		return collapsedRow(calls, lineCount, wall, cost, theme);

	const compactPreview = !options.expanded && !isError && calls.some((call) => call.result);
	const { rows, nestedTexts } = callRows(calls, options.expanded, theme);
	const outputStart = rows.length;
	if (!options.isPartial)
		rows.push(...scriptRows(display.blocks, nestedTexts, calls, compactPreview, theme));
	const preview =
		!options.expanded && rows.length > MAX_PREVIEW_LINES
			? [
					...fadeRowsOf(
						rows.slice(0, MAX_PREVIEW_LINES + 1),
						theme as FadeTheme,
						MAX_PREVIEW_LINES,
					),
					moreText(rows.length - MAX_PREVIEW_LINES, "more line", theme, ctx),
				]
			: rows;
	if (result.details?.fullOutputPath)
		preview.push(theme.fg("muted", `Full output: ${result.details.fullOutputPath}`));
	if (!preview.length)
		preview.push(theme.fg("muted", options.isPartial ? "Running script..." : "(empty output)"));
	// ponytail: script output stays in one section. Do not guess which nested call produced it.
	// Under nested calls it sits with their output, else at the body column.
	if (calls.length > 0)
		for (let i = outputStart; i < preview.length; i++) preview[i] = `${CALL_OUTPUT}${preview[i]}`;
	// ponytail: the preview cap counts logical lines. Long values wrap in full.
	// Add a visual-line viewport if wrapped payloads need a separate height limit.
	const text = options.expanded ? new Text("", 0, 0) : reuseText(ctx.lastComponent);
	text.setText(bodyText(preview.join("\n"), theme));
	return options.isPartial ? text : frameToolResult(text, theme, isError);
}
