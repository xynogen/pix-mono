/**
 * todo.ts — durable execution checklist tool
 *
 * Extracted from the plan extension: the checklist is BUILD-phase execution
 * state that survives context compaction and session restore (persisted via
 * appendEntry("todo-state")). It is universal — other tools and workflow
 * extensions (like plan) drive it — so it lives in pix-core and registers the
 * `todo` tool. State, persistence, and restore are owned end to end here; the
 * checklist is seeded by the model via the tool's `set` action.
 */

import { renderCall } from "@xynogen/pix-pretty/render-row";
import { collapseDelayMs } from "@xynogen/pix-runtime/collapse";
import { defineTool, type ExtensionAPI, type ExtensionContext } from "@xynogen/pix-runtime/host";
import { once } from "@xynogen/pix-runtime/once";
import {
	runTodoAction,
	TODO_TOOL_SPEC,
	type TodoAction,
	type TodoItem,
	type TodoList,
	type TodoParams,
	type TodoResultDetails,
	todoSummary,
} from "./lib.ts";
import { createFocusCard, renderTodoResult } from "./render.ts";
import { renderTodoWidget } from "./widget.ts";

const WIDGET_KEY = "pix-todo:progress";

// ── Turn-based reminder ─────────────────────────────────────────────
// Every TODO_REMINDER_INTERVAL user prompts, recite the open items at the tail
// of context (Manus "recitation") so the model keeps the plan in view. A
// visible custom message, not a system-prompt rewrite: replacing the system
// prompt (forceSystemPrompt) invalidates the prompt cache for the whole
// conversation.
const TODO_REMINDER_INTERVAL = 10;

interface TodoState extends TodoList {
	remind: boolean;
	lastReminderState: string;
	reminderCount: number;
	runFailed: boolean;
	todoTurnCount: number;
	ui: ExtensionContext["ui"] | undefined;
	clearWidgetTimer: ReturnType<typeof setTimeout> | undefined;
}

function createState(): TodoState {
	return {
		todos: [],
		nextTodoId: 1,
		ordered: true,
		remind: false,
		lastReminderState: "",
		reminderCount: 0,
		runFailed: false,
		todoTurnCount: 0,
		ui: undefined,
		clearWidgetTimer: undefined,
	};
}

function stopWidgetTimer(state: TodoState): void {
	clearTimeout(state.clearWidgetTimer);
	state.clearWidgetTimer = undefined;
}

function updateWidget(state: TodoState): void {
	stopWidgetTimer(state);
	const { ui, todos } = state;
	if (!ui?.setWidget) return;
	if (!todos.length) {
		ui.setWidget(WIDGET_KEY, undefined);
		return;
	}
	const snapshot = todos.map((item) => ({ ...item }));
	const sequential = state.ordered;
	ui.setWidget(
		WIDGET_KEY,
		(_tui, theme) => ({
			render: (width) => renderTodoWidget(snapshot, sequential, width, theme),
			invalidate() {},
		}),
		{ placement: "aboveEditor" },
	);
	if (todos.every((item) => item.status === "done")) {
		state.clearWidgetTimer = setTimeout(() => {
			state.ui?.setWidget(WIDGET_KEY, undefined);
			state.clearWidgetTimer = undefined;
		}, collapseDelayMs());
	}
}

function persistTodos(pi: ExtensionAPI, state: TodoState): void {
	const { todos, nextTodoId, ordered, remind } = state;
	pi.appendEntry("todo-state", { todos, nextTodoId, ordered, remind });
}

function registerTodoTool(pi: ExtensionAPI, state: TodoState): () => void {
	const focusCard = createFocusCard();

	// Durable execution checklist for BUILD mode. Survives context compaction
	// and session restore. Plans from `/plan` (.pi/plans/*.md) seed it
	// from their tasks so execution stays anchored to the plan file.
	const tool = defineTool({
		name: "todo",
		label: "Todo",
		// Avoid the default Box shell's one-cell x padding: Todo owns its compact
		// result row and should align its status glyph with other compact tools.
		renderShell: "self",
		...TODO_TOOL_SPEC,
		// Show the `todo <action>` title like other tool calls. Hidden once the
		// card collapses — the collapsed summary row already carries the title.
		renderCall: renderCall(
			"todo",
			() => "",
			(args) => String(args.action ?? ""),
		),
		renderResult: (result, options, theme, context) =>
			renderTodoResult(result, options, theme, context, focusCard),

		async execute(_id, params, _signal, _onUpdate, ctx) {
			state.ui = ctx?.ui ?? state.ui;
			const action = params.action as TodoAction;
			const details = (outcome: TodoResultDetails["outcome"]): TodoResultDetails => ({
				_type: "todoResult",
				action,
				outcome,
				snapshot: state.todos.map((item) => ({ ...item })),
				remind: state.remind,
			});
			const ok = (text: string) => {
				if (action === "set" || action === "clear" || params.remind !== undefined) {
					state.remind = action !== "clear" && (params.remind ?? false);
					state.lastReminderState = "";
					state.reminderCount = 0;
				}
				if (action !== "list" || params.remind !== undefined) persistTodos(pi, state);
				updateWidget(state);
				return {
					content: [
						{
							type: "text" as const,
							text:
								text +
								(params.remind !== undefined || state.remind
									? ` · remind:${state.remind ? "on" : "off"}`
									: ""),
						},
					],
					details: details("success"),
				};
			};
			const fail = (text: string) => ({
				content: [{ type: "text" as const, text }],
				details: details("error"),
				isError: true,
			});
			if (params.remind !== undefined && typeof params.remind !== "boolean") {
				return fail("remind must be a boolean.");
			}
			const r = runTodoAction(state, params as TodoParams);
			return "error" in r ? fail(r.error) : ok(r.text);
		},
	});
	pi.registerTool(tool);
	// Pi cannot unregister a tool; "hidden" withdraws it.
	return () => pi.registerTool({ ...tool, exposure: "hidden" });
}

/** Opt-in continue nudges plus the periodic open-items recitation. */
function registerReminders(pi: ExtensionAPI, state: TodoState): void {
	pi.on("agent_end", (event) => {
		const last = [...event.messages].reverse().find((message) => message.role === "assistant");
		state.runFailed = last?.role === "assistant" && last.stopReason === "error";
	});

	pi.on("agent_settled", (event, ctx) => {
		if (!state.remind || ctx.mode !== "tui" || event.aborted || state.runFailed) return;
		if (!ctx.isIdle() || ctx.hasPendingMessages()) return;
		if (state.todos.some((todo) => todo.status === "blocked")) return;
		const next =
			state.todos.find((todo) => todo.status === "in_progress") ??
			state.todos.find((todo) => todo.status === "pending");
		if (!next) return;

		const progress = JSON.stringify(state.todos.map(({ id, status }) => [id, status]));
		if (progress !== state.lastReminderState) state.reminderCount = 0;
		if (state.reminderCount >= 3) {
			state.remind = false;
			persistTodos(pi, state);
			ctx.ui.notify(
				"Todo reminders paused after 3 nudges without progress. Set remind:true to resume.",
				"warning",
			);
			return;
		}
		pi.sendMessage(
			{
				customType: "pix-todo-reminder",
				content: `Todo reminder — continue #${next.id} ${next.text}. Update status when done; mark blocked if you cannot proceed.`,
				display: true,
			},
			{ triggerTurn: true },
		);
		state.lastReminderState = progress;
		state.reminderCount++;
	});

	pi.on("before_agent_start", async (event) => {
		// Runs started by sendMessage(triggerTurn) are extension follow-ups, not user turns.
		if (event.messageType === "custom") return;
		state.reminderCount = 0;
		state.lastReminderState = "";
		state.todoTurnCount++;
		if (state.todoTurnCount % TODO_REMINDER_INTERVAL !== 0) return;
		if (!state.todos.some((t) => t.status === "pending" || t.status === "in_progress")) return;

		return {
			message: {
				customType: "pix-todo-reminder",
				content:
					"Todo reminder — incomplete items remain:\n" +
					todoSummary(state.todos) +
					"\nCall `todo(action:'list')` to review, then continue working through pending items.",
				display: true,
			},
		};
	});
}

/** Restore the checklist from session entries; drop the widget on shutdown. */
function registerSession(pi: ExtensionAPI, state: TodoState, hideTool: () => void): void {
	pi.on("session_start", async (_event, ctx) => {
		stopWidgetTimer(state);
		state.ui?.setWidget?.(WIDGET_KEY, undefined);
		Object.assign(state, createState(), { ui: ctx.ui });
		// Other hosts cannot show the checklist.
		if (ctx.mode === "rpc") return hideTool();
		const entries = ctx.sessionManager.getEntries() as Array<{
			type: string;
			customType?: string;
			data?: { todos?: TodoItem[]; nextTodoId?: number; ordered?: boolean; remind?: boolean };
		}>;
		const lastTodo = entries
			.filter((e) => e.type === "custom" && e.customType === "todo-state")
			.pop();
		if (Array.isArray(lastTodo?.data?.todos)) {
			state.todos = lastTodo.data.todos;
			state.nextTodoId =
				lastTodo.data.nextTodoId ?? state.todos.reduce((m, t) => Math.max(m, t.id + 1), 1);
			state.ordered = lastTodo.data.ordered ?? true;
			state.remind = lastTodo.data.remind === true;
		}
		updateWidget(state);
	});
	pi.on("session_shutdown", () => {
		stopWidgetTimer(state);
		state.ui?.setWidget?.(WIDGET_KEY, undefined);
		state.ui = undefined;
	});
}

export default function registerTodo(pi: ExtensionAPI): void {
	once(pi, "pix-todo", () => {
		const state = createState();
		const hideTool = registerTodoTool(pi, state);
		registerReminders(pi, state);
		registerSession(pi, state, hideTool);
	});
}
