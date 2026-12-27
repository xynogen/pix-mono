/** Pure checklist logic: types, tool schema, parsing and the actions on a list. */

import { icon } from "@xynogen/pix-pretty/icon-catalog";
import { type Static, Type } from "typebox";

export type TodoStatus = "pending" | "in_progress" | "done" | "blocked";

export interface TodoItem {
	id: number;
	text: string;
	status: TodoStatus;
}

export type TodoAction = "list" | "set" | "add" | "update" | "clear";

export interface TodoResultDetails {
	_type: "todoResult";
	action: TodoAction;
	outcome: "success" | "error";
	snapshot: TodoItem[];
	remind: boolean;
}

/** Resolve the status glyph at render time so a live /pix mode switch applies. */
export function todoGlyph(status: TodoStatus): string {
	const key = {
		pending: "status.pending",
		in_progress: "status.running",
		done: "status.done",
		blocked: "status.blocked",
	} as const;
	return icon(key[status]);
}

/**
 * Skip-guard: when marking an item done, check for earlier items still
 * pending or in_progress. Returns a warning string or "" if none skipped.
 */
function buildSkipWarning(items: TodoItem[], targetId: number): string {
	const skipped = items.filter(
		(o) => o.id < targetId && (o.status === "pending" || o.status === "in_progress"),
	);
	if (skipped.length === 0) return "";
	const ids = skipped.map((s) => `#${s.id} (${s.text})`).join(", ");
	return (
		`\n\n\u26a0 Earlier items still incomplete: ${ids}. ` +
		"Mark each done or blocked before proceeding."
	);
}

const parseItems = (raw: string): string[] =>
	raw
		.split("\n")
		.map((l) => l.replace(/^\s*(?:\d+[.)]|[-*•])\s*/, "").trim())
		.filter(Boolean);

const STATUSES: readonly TodoStatus[] = ["pending", "in_progress", "done", "blocked"];

interface TodoUpdateOp {
	id: number;
	status: TodoStatus;
}

/**
 * Parse the batch `updates` string: comma/newline separated `id:status` pairs
 * (e.g. "3:done, 4:blocked"). Returns an error string on the first bad token so
 * the model gets one precise correction instead of a silent partial apply.
 */
function parseUpdates(raw: string): { ops: TodoUpdateOp[] } | { error: string } {
	const ops: TodoUpdateOp[] = [];
	for (const token of raw.split(/[,\n]/)) {
		const tok = token.trim();
		if (!tok) continue;
		const m = /^#?(\d+)\s*[:=]\s*(\w+)$/.exec(tok);
		if (!m) return { error: `Bad update token "${tok}" — expected "id:status".` };
		const status = m[2] as TodoStatus;
		if (!STATUSES.includes(status))
			return { error: `Bad status "${m[2]}" — expected one of ${STATUSES.join(", ")}.` };
		ops.push({ id: Number(m[1]), status });
	}
	return ops.length
		? { ops }
		: { error: 'update requires `updates` ("id:status") or `id`+`status`.' };
}

// Durable execution checklist for BUILD mode. Survives context compaction
// and session restore. Plans from `/plan` (.pi/plans/*.md) seed it
// from their tasks so execution stays anchored to the plan file.
export const TODO_TOOL_SPEC = {
	description:
		"Track BUILD-phase execution progress. Durable across context compaction. Actions: list, set (replace all items from newline/numbered text), add, update (change one or more items' status — batch via `updates`), clear.",
	promptSnippet:
		"todo(action, items?, updates?, id?, status?, text?, remind?) — action: list|set|add|update|clear. Use to track implementation progress, especially when executing a plan.",
	promptGuidelines: [
		"When you start executing a multi-step plan in BUILD mode, seed the todo list with `todo(action:'set', items: <plan Implementation Phases>)`.",
		"Batch status changes in ONE call: `todo(action:'update', updates:'3:done,4:in_progress')`. Opening an item auto-closes earlier ones (ordered lists), so do not send per-item update calls.",
		"When marking an item done, the tool checks for earlier incomplete items and warns you — resolve each skipped item (mark done or blocked) before moving on.",
		"If the list is NOT a sequential run (items independent, done in any order), pass `ordered:false` on `set` — that disables the cascade-close and skip warning.",
		"Call `todo(action:'list')` to recover your place after long runs or context compaction.",
		"Set `remind:true` to opt into visible continue reminders while tasks remain; `remind:false` disables them. Reminders stop on interruption, error, blocked work, or 3 nudges without progress.",
	],
	parameters: Type.Object({
		action: Type.Enum(["list", "set", "add", "update", "clear"] as const, {
			type: "string",
			description:
				'Required operation: "list" shows items; "set" replaces all from items; "add" appends items; "update" changes one or more items by id; "clear" removes all.',
		}),
		items: Type.Optional(
			Type.String({
				description: "For set/add: newline-separated or numbered list of todo texts.",
			}),
		),
		updates: Type.Optional(
			Type.String({
				description:
					'For update (preferred for status changes): comma-separated "id:status" pairs, e.g. "3:done,4:in_progress". Applied in order.',
			}),
		),
		id: Type.Optional(Type.Number({ description: "For update: single target todo id." })),
		status: Type.Optional(
			Type.Enum(["pending", "in_progress", "done", "blocked"] as const, {
				type: "string",
				description:
					'For update: "pending" = not started; "in_progress" = active; "done" = finished; "blocked" = cannot proceed.',
			}),
		),
		text: Type.Optional(
			Type.String({
				description: "For update: replacement text (optional).",
			}),
		),
		ordered: Type.Optional(
			Type.Boolean({
				description:
					"For set: true (default) = sequential run (opening/completing an item cascades to earlier ones and warns on skips); false = independent items done in any order.",
			}),
		),
		remind: Type.Optional(
			Type.Boolean({
				description:
					"Continue reminders when unfinished (TUI only). Default false on set; omitted on other actions keeps current value. Clear disables.",
			}),
		),
	}),
};

export type TodoParams = Static<typeof TODO_TOOL_SPEC.parameters>;

/**
 * The `update` action. Mutates items in `todos` in place. Batch form (`updates`) is preferred —
 * one call closes many items; single form (`id`+`status`/`text`) stays supported for renames.
 */
function applyTodoUpdate(
	todos: TodoItem[],
	ordered: boolean,
	params: Pick<TodoParams, "updates" | "id" | "status" | "text">,
	hint: () => string,
): { text: string } | { error: string } {
	let ops: TodoUpdateOp[] = [];
	if (params.updates) {
		const parsed = parseUpdates(params.updates);
		if ("error" in parsed) return parsed;
		ops = parsed.ops;
	} else if (params.id !== undefined && params.status) {
		ops = [{ id: params.id, status: params.status }];
	}

	const missing = ops.filter((o) => !todos.some((t) => t.id === o.id)).map((o) => o.id);
	if (missing.length) return { error: `No todo with id ${missing.join(", ")}.` };

	// Text-only / no-op single update: keep the legacy tolerant path.
	if (!ops.length) {
		const t = todos.find((x) => x.id === params.id);
		if (!t) return { error: `No todo with id ${params.id}.` };
		if (params.text) t.text = params.text;
		return { text: `#${t.id} ${t.status} · ${hint()}` };
	}

	const autoClosed = new Set<number>();
	let skipWarning = "";
	for (const op of ops) {
		const t = todos.find((x) => x.id === op.id) as TodoItem;
		// Sequential-progress invariant (ordered lists only): opening a task
		// means everything before it is finished. Cascade-close every earlier
		// pending or in_progress item so the model never has to mark skipped
		// steps done by hand. `blocked` is left untouched. Unordered lists
		// treat each item independently — no cascade, no skip warning.
		if (ordered && op.status === "in_progress")
			for (const other of todos)
				if (other.id < t.id && (other.status === "pending" || other.status === "in_progress")) {
					other.status = "done";
					autoClosed.add(other.id);
				}

		// Only the last op's skip state matters — earlier ops in the same
		// batch may legitimately still be settling.
		skipWarning = ordered && op.status === "done" ? buildSkipWarning(todos, t.id) : "";
		t.status = op.status;
	}
	// Text rename only applies to a single-target update.
	const only = ops.length === 1 ? ops[0] : undefined;
	if (params.text && only) {
		const t = todos.find((x) => x.id === only.id) as TodoItem;
		t.text = params.text;
	}

	// Delta-only echo: the model already holds the list; re-sending it on
	// every update is pure token waste. The TUI card still renders the
	// full checklist from `details.snapshot`.
	const applied = ops.map((o) => `#${o.id} ${o.status}`).join(", ");
	const auto = autoClosed.size
		? ` (auto-done ${[...autoClosed].map((i) => `#${i}`).join(",")})`
		: "";
	return { text: `${applied}${auto} · ${hint()}${skipWarning}` };
}

export function todoSummary(todos: TodoItem[]): string {
	if (!todos.length) return "(no todos)";
	const done = todos.filter((t) => t.status === "done").length;
	const lines = todos.map((t) => `${todoGlyph(t.status)} ${t.id}. ${t.text}`);
	return `Todos ${done}/${todos.length} done:\n${lines.join("\n")}`;
}

/** Compact next-step hint for the delta echo — the full list is already in
 *  the transcript and the tool card, so re-sending it is token waste. */
function todoHint(todos: TodoItem[]): string {
	const done = todos.filter((t) => t.status === "done").length;
	const next =
		todos.find((t) => t.status === "in_progress") ?? todos.find((t) => t.status === "pending");
	if (!next) return `${done}/${todos.length} done — all items closed.`;
	return `${done}/${todos.length} done — next #${next.id} ${next.text}`;
}

export interface TodoList {
	todos: TodoItem[];
	nextTodoId: number;
	/**
	 * Whether the current list is a sequential run. Ordered lists cascade-close
	 * earlier items and warn on out-of-order completion; unordered lists treat
	 * every item as independent. Default true — plans are usually sequential.
	 */
	ordered: boolean;
}

/** Apply one tool action to `list` in place; returns the reply text or an error. */
export function runTodoAction(
	list: TodoList,
	params: TodoParams,
): { text: string } | { error: string } {
	switch (params.action) {
		case "list":
			return { text: todoSummary(list.todos) };

		case "set": {
			const texts = parseItems(params.items ?? "");
			if (!texts.length) return { error: "set requires non-empty `items`." };
			list.ordered = (params.ordered as boolean | undefined) ?? true;
			list.nextTodoId = 1;
			list.todos = texts.map((text) => ({
				id: list.nextTodoId++,
				text,
				status: "pending" as TodoStatus,
			}));
			return { text: todoSummary(list.todos) };
		}

		case "add": {
			const texts = parseItems(params.items ?? "");
			if (!texts.length) return { error: "add requires non-empty `items`." };
			for (const text of texts) list.todos.push({ id: list.nextTodoId++, text, status: "pending" });
			return { text: todoSummary(list.todos) };
		}

		case "update":
			return applyTodoUpdate(list.todos, list.ordered, params, () => todoHint(list.todos));

		case "clear":
			list.todos = [];
			list.nextTodoId = 1;
			list.ordered = true;
			return { text: "Todos cleared." };

		default:
			return { error: `Unknown action: ${String(params.action)}` };
	}
}
