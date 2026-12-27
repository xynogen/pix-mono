/** Tool card rendering: kanban board, collapsed summary row and card focus. */

import { bodyText, frameToolResult } from "@xynogen/pix-pretty/frame";
import { dotJoin, renderRow } from "@xynogen/pix-pretty/render-row";
import { getTextContent } from "@xynogen/pix-pretty/result";
import { Text, type ToolRenderResultOptions } from "@xynogen/pix-pretty/tui";
import type { RenderContextLike, ThemeLike, ToolResultLike } from "@xynogen/pix-pretty/types";
import { terminalWidth } from "@xynogen/pix-pretty/utils";
import { type CollapseState, tickCollapse } from "@xynogen/pix-runtime/collapse";
import { type TodoItem, type TodoResultDetails, type TodoStatus, todoGlyph } from "./lib.ts";

/** Theme color key per status — drives both glyph and (for active) row tint. */
const TODO_COLOR: Record<TodoStatus, string> = {
	pending: "text",
	in_progress: "accent",
	done: "success",
	blocked: "error",
};

export type TodoTheme = Parameters<typeof renderRow>[0] & {
	fg: (color: string, text: string) => string;
	bold: (text: string) => string;
};

/** One-line shared summary used once a card has collapsed. */
export function renderTodoSummaryLine(items: TodoItem[], theme: TodoTheme, width?: number): string {
	if (!items.length) return renderRow(theme, "todo", "empty", "", "success", width);
	const done = items.filter((t) => t.status === "done").length;
	const active = items.find((t) => t.status === "in_progress");
	const blocked = items.filter((t) => t.status === "blocked").length;
	const meta = dotJoin([`${done}/${items.length} done`, blocked > 0 && `${blocked} blocked`]);
	const target = active
		? `#${active.id} ${active.text}`
		: done === items.length
			? "complete"
			: "checklist";
	// Blocked work with nothing active is not a success — surface the warning glyph
	// (text meta already names the block count) so status is not color-only.
	const status = blocked > 0 && !active && done !== items.length ? "warning" : "success";
	return renderRow(theme, "todo", target, meta, status, width);
}

/** Kanban columns in workflow order: To Do → In Progress → Done → Blocked. */
const KANBAN_LANES: ReadonlyArray<{ status: TodoStatus; title: string }> = [
	{ status: "pending", title: "To Do" },
	{ status: "in_progress", title: "In Progress" },
	{ status: "done", title: "Done" },
	{ status: "blocked", title: "Blocked" },
];

const COL_SEP = " │ "; // vertical separator between columns
const MIN_COL_WIDTH = 12;

/** Pad plain text to `w` (truncate with … if longer) BEFORE coloring, so ANSI
 *  codes never throw off column alignment. */
function cell(text: string, w: number): string {
	if (text.length > w) return `${text.slice(0, Math.max(0, w - 1))}…`;
	return text.padEnd(w);
}

/**
 * Horizontal kanban board for the TUI: one column per status, cards stacked
 * under each header, aligned into a table. Each column sizes to its own widest
 * cell (header or card) so the table stays compact, capped at the even terminal
 * split so a single long card can't blow out the row (text truncates with …).
 * ponytail: per-column shrink-to-fit, capped at even split. Upgrade path is a
 * width-responsive fallback to stacked swimlanes on very narrow terminals
 * (see pix-sec design doc).
 */
export function renderTodoLines(items: TodoItem[], theme: TodoTheme): string {
	// The placeholder sits in the body column; the board itself is a full-width table.
	if (!items.length) return bodyText(theme.fg("muted", "(no todos)"), theme);

	const cols = KANBAN_LANES.map((lane) => {
		const laneItems = items.filter((t) => t.status === lane.status);
		return {
			...lane,
			items: laneItems,
			header: `${lane.title} (${laneItems.length})`,
			cards: laneItems.map((t) => `${todoGlyph(t.status)} ${t.text}`),
		};
	});
	const gutters = (cols.length - 1) * COL_SEP.length;
	// Cap: even terminal split — the old fixed width, now an upper bound.
	const cap = Math.max(MIN_COL_WIDTH, Math.floor((terminalWidth() - gutters) / cols.length));
	// Compact: shrink each column to its widest cell, but never past the cap.
	const widths = cols.map((c) =>
		Math.min(cap, Math.max(c.header.length, ...c.cards.map((s) => s.length))),
	);
	const rowCount = Math.max(...cols.map((c) => c.items.length));
	const sep = theme.fg("muted", COL_SEP);

	const headerRow = cols
		.map((c, i) => theme.fg(TODO_COLOR[c.status], cell(c.header, widths[i] ?? 0)))
		.join(sep);

	const rows: string[] = [];
	for (let r = 0; r < rowCount; r++) {
		const row = cols
			.map((c, i) => {
				const w = widths[i] ?? 0;
				const t = c.items[r];
				if (!t) return " ".repeat(w);
				const padded = cell(c.cards[r] ?? "", w);
				// Card body shares its status color (matches the glyph); the in-flight
				// card is also bolded so the eye lands on it first.
				return t.status === "in_progress"
					? theme.bold(theme.fg("accent", padded))
					: theme.fg(TODO_COLOR[t.status], padded);
			})
			.join(sep);
		rows.push(row);
	}

	return [headerRow, ...rows].join("\n");
}

type FocusCard = (state: CollapseState, invalidate: () => void) => void;

export function renderTodoResult(
	result: ToolResultLike,
	options: ToolRenderResultOptions,
	theme: ThemeLike,
	context: RenderContextLike,
	focusCard: FocusCard,
) {
	const details = result.details as TodoResultDetails | undefined;
	const resultText = getTextContent(result);
	const isPartial = options.isPartial === true;
	const state = context.state as CollapseState;
	if (context.isError || details?.outcome === "error" || !details) {
		const component = new Text(bodyText(resultText, theme), 0, 0);
		if (isPartial) return component;
		const isError = context.isError || details?.outcome === "error";
		if (tickCollapse("todo", state, context.invalidate, options.expanded)) {
			const row = renderRow(
				theme as TodoTheme,
				"todo",
				resultText.split("\n")[0] ?? "",
				"",
				isError ? "error" : "success",
			);
			return new Text(row, 0, 0);
		}
		return frameToolResult(component, theme, isError);
	}

	const collapsed = !isPartial && tickCollapse("todo", state, context.invalidate, options.expanded);
	if (collapsed) {
		return {
			render: (width: number) =>
				new Text(renderTodoSummaryLine(details.snapshot, theme as TodoTheme, width), 0, 0).render(
					width,
				),
			invalidate() {},
		};
	}
	// An open card claims focus, collapsing any earlier open board.
	focusCard(state, context.invalidate);
	const component = new Text(renderTodoLines(details.snapshot, theme as TodoTheme), 0, 0);
	if (isPartial) return component;
	return frameToolResult(component, theme, false);
}

/**
 * Single-open policy: only the newest todo card stays expanded. When a new
 * card first renders (its state bag is unseen), collapse the previously
 * focused card so two boards are never open at once. A card that is itself
 * already collapsed never steals focus, so the invalidate re-render it
 * triggers can't ping-pong.
 */
export function createFocusCard(): FocusCard {
	let focused: { state: CollapseState; invalidate: () => void } | undefined;
	function focusCard(state: CollapseState, invalidate: () => void) {
		if (focused?.state === state) return; // already the focused card
		const prev = focused;
		focused = { state, invalidate };
		if (prev && !prev.state.collapsed) {
			if (prev.state.timer) {
				clearTimeout(prev.state.timer);
				prev.state.timer = undefined;
			}
			prev.state.collapsed = true;
			prev.invalidate();
		}
	}
	return focusCard;
}
