import { beforeEach, describe, expect, test } from "bun:test";
import { BODY_PAD } from "@xynogen/pix-pretty/frame";
import { collapseSection } from "@xynogen/pix-runtime/sections";
import { captureRows, roleTheme, withUiFixture } from "../../../scripts/ui-capture.ts";
import type { TodoItem } from "../src/lib.ts";
import { renderTodoLines, renderTodoSummaryLine } from "../src/render.ts";
import registerTodo from "../src/todo.ts";

// registerTodo wraps its body in once(pi, "pix-todo") — a per-instance
// WeakMap guard that dedupes activation across pix-core + a standalone install.
// Tests re-register a fresh host per case. Clear the registry between tests so
// that the same pi object can be re-used without cross-test interference.
beforeEach(() => {
	delete (globalThis as { __pixOnce?: WeakMap<object, Set<string>> }).__pixOnce;
});

// Stub theme tags each fragment with its color/bold so assertions can verify
// which status got which tint, without depending on real ANSI codes.
const tagTheme = {
	fg: (color: string, text: string) => `[${color}]${text}[/]`,
	bold: (text: string) => `<b>${text}</b>`,
};

// ─── Helpers ────────────────────────────────────────────────────────────────

/** Create a mock ExtensionAPI that captures the registered tool's execute fn. */
function makeHost(
	initialEntries: Array<{
		type: string;
		customType?: string;
		data?: unknown;
	}> = [],
) {
	let capturedParameters: unknown;
	let capturedRenderShell: unknown;
	let capturedExecute:
		| ((
				id: string,
				params: Record<string, unknown>,
		  ) => Promise<{
				content: Array<{ type: string; text: string }>;
				details?: unknown;
				isError?: boolean;
		  }>)
		| null = null;
	const appendCalls: Array<{ type: string; data: unknown }> = [];
	const messages: Array<{
		message: { customType: string; content: string; display: boolean };
		options: unknown;
	}> = [];
	const handlers: Record<string, Array<(event: unknown, ctx?: unknown) => unknown>> = {};

	let capturedRender:
		| ((
				result: unknown,
				options: unknown,
				theme: unknown,
				context: unknown,
		  ) => { render(width: number): readonly string[] })
		| null = null;
	let capturedRenderCall:
		| ((
				args: unknown,
				theme: unknown,
				context: unknown,
		  ) => { render(width: number): readonly string[] })
		| null = null;

	const pi = {
		registerTool(def: {
			name: string;
			parameters: unknown;
			execute: typeof capturedExecute;
			renderShell?: unknown;
			renderCall?: typeof capturedRenderCall;
			renderResult?: typeof capturedRender;
		}) {
			capturedParameters = def.parameters;
			capturedRenderShell = def.renderShell;
			capturedExecute = def.execute;
			if (def.renderCall) capturedRenderCall = def.renderCall;
			if (def.renderResult) capturedRender = def.renderResult;
		},
		appendEntry(type: string, data: unknown) {
			appendCalls.push({ type, data });
		},
		sendMessage(
			message: { customType: string; content: string; display: boolean },
			options: unknown,
		) {
			messages.push({ message, options });
		},
		on(ev: string, fn: (event: unknown, ctx?: unknown) => unknown) {
			if (!handlers[ev]) handlers[ev] = [];
			handlers[ev].push(fn);
		},
		async emit(ev: string, event?: unknown, ctx?: unknown): Promise<unknown> {
			let last: unknown;
			for (const fn of handlers[ev] ?? []) {
				const result = await fn(event, ctx && { mode: "tui", ...ctx });
				if (result !== undefined) last = result;
			}
			return last;
		},
	} as never;

	const sessionManager = {
		getEntries() {
			return initialEntries;
		},
	};

	return {
		pi,
		sessionManager,
		get parameters() {
			if (!capturedParameters) throw new Error("parameters not captured");
			return capturedParameters;
		},
		get execute() {
			if (!capturedExecute) throw new Error("execute not captured");
			return capturedExecute;
		},
		get renderShell() {
			return capturedRenderShell;
		},
		get renderCall() {
			if (!capturedRenderCall) throw new Error("renderCall not captured");
			return capturedRenderCall;
		},
		get render() {
			if (!capturedRender) throw new Error("render not captured");
			return capturedRender;
		},
		appendCalls,
		messages,
		async emit(ev: string, event?: unknown, ctx?: unknown): Promise<unknown> {
			let last: unknown;
			for (const fn of handlers[ev] ?? []) {
				const result = await fn(event, ctx && { mode: "tui", ...ctx });
				if (result !== undefined) last = result;
			}
			return last;
		},
	};
}

async function run(
	execute: (
		id: string,
		params: Record<string, unknown>,
	) => Promise<{
		content: Array<{ type: string; text: string }>;
		details?: unknown;
		isError?: boolean;
	}>,
	params: Record<string, unknown>,
) {
	return execute("call-1", params);
}

function text(result: { content: Array<{ type: string; text: string }> }) {
	return result.content.map((c) => c.text).join("\n");
}

/** The result's snapshot (status source of truth), independent of the
 *  delta-only echo text. Returns an id→item map for concise assertions. */
function snap(result: { details?: unknown }): Record<number, TodoItem> {
	const details = result.details as { snapshot?: TodoItem[] } | undefined;
	const out: Record<number, TodoItem> = {};
	for (const item of details?.snapshot ?? []) out[item.id] = item;
	return out;
}

// ─── Tool schema ────────────────────────────────────────────────────────────

test("todo exposes action and status as guided string enums", () => {
	const host = makeHost();
	registerTodo(host.pi);
	const schema = host.parameters as {
		properties: {
			action: { type?: string; enum?: string[]; description?: string };
			status: { type?: string; enum?: string[]; description?: string };
		};
	};
	const action = schema.properties.action;
	const status = schema.properties.status;

	expect(action.type).toBe("string");
	expect(action.enum).toEqual(["list", "set", "add", "update", "clear"]);
	expect(action.description).toContain('"list" shows items');
	expect(action.description).toContain('"update" changes one or more items by id');
	expect(status?.type).toBe("string");
	expect(status?.enum).toEqual(["pending", "in_progress", "done", "blocked"]);
	expect(status?.description).toContain('"pending" = not started');
	expect(status?.description).toContain('"blocked" = cannot proceed');
});

describe("continue reminders", () => {
	const ctx = {
		mode: "tui",
		isIdle: () => true,
		hasPendingMessages: () => false,
		ui: { notify: () => {} },
	};
	async function setup(remind?: boolean) {
		const host = makeHost();
		registerTodo(host.pi);
		await run(host.execute, { action: "set", items: "alpha\nbravo", remind });
		return host;
	}

	test("opt-in flag persists and sends a visible next-task continuation", async () => {
		const host = await setup(true);
		expect(
			(host.parameters as { properties: { remind: { type: string } } }).properties.remind.type,
		).toBe("boolean");
		expect(host.appendCalls.at(-1)?.data).toMatchObject({ remind: true });
		await host.emit("agent_settled", { aborted: false }, ctx);
		expect(host.messages).toEqual([
			{
				message: {
					customType: "pix-todo-reminder",
					content: expect.stringMatching(/continue #1 alpha/),
					display: true,
				},
				options: { triggerTurn: true },
			},
		]);
	});

	test("off by default, toggleable via list, and reset by set or clear", async () => {
		const host = await setup();
		await host.emit("agent_settled", {}, ctx);
		expect(host.messages).toHaveLength(0);
		for (const params of [
			{ action: "list", remind: true },
			{ action: "list", remind: false },
			{ action: "list", remind: true },
			{ action: "set", items: "new list" },
			{ action: "list", remind: true },
			{ action: "clear" },
		]) {
			await run(host.execute, params);
			await host.emit("agent_settled", {}, ctx);
		}
		expect(host.messages).toHaveLength(3);
		expect(host.appendCalls.at(-1)?.data).toMatchObject({ remind: false, todos: [] });
	});

	test("invalid flag or failed update leaves reminder state unchanged", async () => {
		const host = await setup();
		for (const params of [
			{ action: "list", remind: "true" },
			{ action: "update", id: 99, status: "done", remind: true },
		]) {
			expect((await run(host.execute, params)).isError).toBe(true);
		}
		await host.emit("agent_settled", {}, ctx);
		expect(host.messages).toHaveLength(0);
	});

	test("skips interrupted, busy, queued and non-TUI runs", async () => {
		const host = await setup(true);
		await host.emit("agent_settled", { aborted: true }, ctx);
		for (const extra of [
			{ isIdle: () => false },
			{ hasPendingMessages: () => true },
			...["rpc", "json", "print"].map((mode) => ({ mode })),
		]) {
			await host.emit("agent_settled", {}, { ...ctx, ...extra });
		}
		expect(host.messages).toHaveLength(0);
	});

	test("errors pause until a successful run; blocked and complete lists stop", async () => {
		const host = await setup(true);
		await host.emit("agent_end", { messages: [{ role: "assistant", stopReason: "error" }] });
		await host.emit("agent_settled", {}, ctx);
		expect(host.messages).toHaveLength(0);
		await host.emit("agent_end", { messages: [{ role: "assistant", stopReason: "stop" }] });
		await host.emit("agent_settled", {}, ctx);
		expect(host.messages).toHaveLength(1);
		await run(host.execute, { action: "update", id: 1, status: "blocked" });
		await host.emit("agent_settled", {}, ctx);
		await run(host.execute, { action: "update", updates: "1:done,2:done" });
		await host.emit("agent_settled", {}, ctx);
		expect(host.messages).toHaveLength(1);
	});

	test("three reminders without progress disable and persist the flag", async () => {
		const host = await setup(true);
		const warnings: string[] = [];
		const context = { ...ctx, ui: { notify: (text: string) => warnings.push(text) } };
		for (let i = 0; i < 5; i++) {
			await host.emit("before_agent_start", { messageType: "custom" });
			await host.emit("agent_settled", {}, context);
		}
		expect(host.messages).toHaveLength(3);
		expect(warnings).toEqual([expect.stringMatching(/3 nudges without progress/)]);
		expect(host.appendCalls.at(-1)?.data).toMatchObject({ remind: false });
	});

	test("status progress resets the stall guard; omission preserves opt-in", async () => {
		const host = await setup(true);
		for (let i = 0; i < 3; i++) await host.emit("agent_settled", {}, ctx);
		await run(host.execute, { action: "update", id: 1, status: "done" });
		await host.emit("agent_settled", {}, ctx);
		expect(host.messages).toHaveLength(4);
		expect(host.messages.at(-1)?.message.content).toMatch(/continue #2 bravo/);
	});

	test("restore honors persisted opt-in and clears state on a new session", async () => {
		const entries = [
			{
				type: "custom",
				customType: "todo-state",
				data: { todos: [{ id: 1, text: "restored", status: "pending" }], remind: true },
			},
		];
		const host = makeHost(entries);
		registerTodo(host.pi);
		await host.emit("session_start", {}, { sessionManager: host.sessionManager });
		await host.emit("agent_settled", {}, ctx);
		expect(host.messages).toHaveLength(1);
		entries.length = 0;
		await host.emit("session_start", {}, { sessionManager: host.sessionManager });
		await host.emit("agent_settled", {}, ctx);
		expect(host.messages).toHaveLength(1);
		expect(text(await run(host.execute, { action: "list" }))).toBe("(no todos)");
	});
});

// ─── parseItems (via set/add) ───────────────────────────────────────────────

describe("todo actions", () => {
	test("list on empty returns (no todos)", async () => {
		const host = makeHost();
		registerTodo(host.pi);
		await host.emit("session_start", {}, { sessionManager: host.sessionManager });
		const result = await run(host.execute, { action: "list" });
		expect(text(result)).toBe("(no todos)");
	});

	test("set creates items from newline text", async () => {
		const host = makeHost();
		registerTodo(host.pi);
		await host.emit("session_start", {}, { sessionManager: host.sessionManager });
		const result = await run(host.execute, {
			action: "set",
			items: "alpha\nbravo\ncharlie",
		});
		const out = text(result);
		expect(out).toContain("Todos 0/3 done");
		expect(out).toContain("○ 1. alpha");
		expect(out).toContain("○ 2. bravo");
		expect(out).toContain("○ 3. charlie");
	});

	test("set creates items from numbered list", async () => {
		const host = makeHost();
		registerTodo(host.pi);
		await host.emit("session_start", {}, { sessionManager: host.sessionManager });
		const result = await run(host.execute, {
			action: "set",
			items: "1. alpha\n2. bravo",
		});
		expect(text(result)).toContain("○ 1. alpha");
	});

	test("set creates items from bullet list", async () => {
		const host = makeHost();
		registerTodo(host.pi);
		await host.emit("session_start", {}, { sessionManager: host.sessionManager });
		const result = await run(host.execute, {
			action: "set",
			items: "- alpha\n* bravo",
		});
		expect(text(result)).toContain("○ 1. alpha");
		expect(text(result)).toContain("○ 2. bravo");
	});

	test("set ignores empty lines", async () => {
		const host = makeHost();
		registerTodo(host.pi);
		await host.emit("session_start", {}, { sessionManager: host.sessionManager });
		const result = await run(host.execute, {
			action: "set",
			items: "alpha\n\nbravo\n  \ncharlie",
		});
		expect(text(result)).toContain("Todos 0/3 done");
	});

	test("set with empty items returns error", async () => {
		const host = makeHost();
		registerTodo(host.pi);
		await host.emit("session_start", {}, { sessionManager: host.sessionManager });
		const result = await run(host.execute, { action: "set", items: "" });
		expect(result.isError).toBe(true);
		expect(text(result)).toContain("non-empty");
	});

	test("set with only whitespace returns error", async () => {
		const host = makeHost();
		registerTodo(host.pi);
		await host.emit("session_start", {}, { sessionManager: host.sessionManager });
		const result = await run(host.execute, { action: "set", items: "  \n  " });
		expect(result.isError).toBe(true);
	});

	test("set resets ids on re-set", async () => {
		const host = makeHost();
		registerTodo(host.pi);
		await host.emit("session_start", {}, { sessionManager: host.sessionManager });
		await run(host.execute, { action: "set", items: "first\nsecond" });
		const result = await run(host.execute, { action: "set", items: "new" });
		expect(text(result)).toContain("○ 1. new");
		expect(text(result)).toContain("Todos 0/1 done");
	});

	test("add appends items", async () => {
		const host = makeHost();
		registerTodo(host.pi);
		await host.emit("session_start", {}, { sessionManager: host.sessionManager });
		await run(host.execute, { action: "set", items: "alpha" });
		const result = await run(host.execute, {
			action: "add",
			items: "bravo\ncharlie",
		});
		const out = text(result);
		expect(out).toContain("○ 1. alpha");
		expect(out).toContain("○ 2. bravo");
		expect(out).toContain("○ 3. charlie");
		expect(out).toContain("Todos 0/3 done");
	});

	test("add with ids continuing sequence", async () => {
		const host = makeHost();
		registerTodo(host.pi);
		await host.emit("session_start", {}, { sessionManager: host.sessionManager });
		await run(host.execute, { action: "set", items: "first\nsecond\nthird" });
		const result = await run(host.execute, { action: "add", items: "fourth" });
		expect(text(result)).toContain("○ 4. fourth");
	});

	test("add with empty items returns error", async () => {
		const host = makeHost();
		registerTodo(host.pi);
		await host.emit("session_start", {}, { sessionManager: host.sessionManager });
		const result = await run(host.execute, { action: "add", items: "" });
		expect(result.isError).toBe(true);
		expect(text(result)).toContain("non-empty");
	});

	test("update changes status", async () => {
		const host = makeHost();
		registerTodo(host.pi);
		await host.emit("session_start", {}, { sessionManager: host.sessionManager });
		await run(host.execute, { action: "set", items: "alpha\nbravo" });
		const result = await run(host.execute, {
			action: "update",
			id: 1,
			status: "done",
		});
		// Delta echo names the applied op + next-step hint; state lives in snapshot.
		expect(text(result)).toContain("#1 done");
		const s = snap(result);
		expect(s[1]?.status).toBe("done");
		expect(s[2]?.status).toBe("pending");
	});

	test("update changes text", async () => {
		const host = makeHost();
		registerTodo(host.pi);
		await host.emit("session_start", {}, { sessionManager: host.sessionManager });
		await run(host.execute, { action: "set", items: "old name" });
		const result = await run(host.execute, {
			action: "update",
			id: 1,
			status: "in_progress",
			text: "new name",
		});
		expect(snap(result)[1]?.text).toBe("new name");
	});

	test("update changes status and text together", async () => {
		const host = makeHost();
		registerTodo(host.pi);
		await host.emit("session_start", {}, { sessionManager: host.sessionManager });
		await run(host.execute, { action: "set", items: "alpha" });
		const result = await run(host.execute, {
			action: "update",
			id: 1,
			status: "blocked",
			text: "alpha (waiting)",
		});
		const s = snap(result);
		expect(s[1]?.status).toBe("blocked");
		expect(s[1]?.text).toBe("alpha (waiting)");
	});

	test("batch updates apply several id:status pairs in one call", async () => {
		const host = makeHost();
		registerTodo(host.pi);
		await host.emit("session_start", {}, { sessionManager: host.sessionManager });
		await run(host.execute, { action: "set", items: "a\nb\nc" });
		const result = await run(host.execute, {
			action: "update",
			updates: "1:done, 2:done, 3:in_progress",
		});
		expect(text(result)).toContain("#1 done, #2 done, #3 in_progress");
		const s = snap(result);
		expect(s[1]?.status).toBe("done");
		expect(s[2]?.status).toBe("done");
		expect(s[3]?.status).toBe("in_progress");
	});

	test("batch updates reject an unknown id before applying", async () => {
		const host = makeHost();
		registerTodo(host.pi);
		await host.emit("session_start", {}, { sessionManager: host.sessionManager });
		await run(host.execute, { action: "set", items: "a\nb" });
		const result = await run(host.execute, { action: "update", updates: "1:done, 9:done" });
		expect(result.isError).toBe(true);
		expect(text(result)).toContain("9");
	});

	test("opening a new in_progress closes the previous one", async () => {
		const host = makeHost();
		registerTodo(host.pi);
		await host.emit("session_start", {}, { sessionManager: host.sessionManager });
		await run(host.execute, { action: "set", items: "a\nb\nc" });
		await run(host.execute, { action: "update", id: 1, status: "in_progress" });
		const result = await run(host.execute, {
			action: "update",
			id: 2,
			status: "in_progress",
		});
		const s = snap(result);
		expect(s[1]?.status).toBe("done"); // auto-closed
		expect(s[2]?.status).toBe("in_progress"); // now active
		expect(s[3]?.status).toBe("pending");
	});

	test("opening a later item cascade-closes skipped pending items", async () => {
		const host = makeHost();
		registerTodo(host.pi);
		await host.emit("session_start", {}, { sessionManager: host.sessionManager });
		await run(host.execute, { action: "set", items: "a\nb\nc\nd" });
		// Jump straight to id 4 without opening 1-3; they should all auto-close.
		const result = await run(host.execute, {
			action: "update",
			id: 4,
			status: "in_progress",
		});
		const s = snap(result);
		expect(s[1]?.status).toBe("done");
		expect(s[2]?.status).toBe("done");
		expect(s[3]?.status).toBe("done");
		expect(s[4]?.status).toBe("in_progress");
		expect(text(result)).toContain("auto-done #1,#2,#3");
	});

	test("cascade-close leaves a blocked earlier item untouched", async () => {
		const host = makeHost();
		registerTodo(host.pi);
		await host.emit("session_start", {}, { sessionManager: host.sessionManager });
		await run(host.execute, { action: "set", items: "a\nb\nc" });
		await run(host.execute, { action: "update", id: 1, status: "blocked" });
		const result = await run(host.execute, {
			action: "update",
			id: 3,
			status: "in_progress",
		});
		const s = snap(result);
		expect(s[1]?.status).toBe("blocked"); // still blocked, not force-closed
		expect(s[2]?.status).toBe("done"); // pending -> done
		expect(s[3]?.status).toBe("in_progress");
	});

	test("update unknown id returns error", async () => {
		const host = makeHost();
		registerTodo(host.pi);
		await host.emit("session_start", {}, { sessionManager: host.sessionManager });
		const result = await run(host.execute, {
			action: "update",
			id: 999,
			status: "done",
		});
		expect(result.isError).toBe(true);
		expect(text(result)).toContain("999");
	});

	test("update without status or text does nothing", async () => {
		const host = makeHost();
		registerTodo(host.pi);
		await host.emit("session_start", {}, { sessionManager: host.sessionManager });
		await run(host.execute, { action: "set", items: "unchanged" });
		const result = await run(host.execute, { action: "update", id: 1 });
		const s = snap(result);
		expect(s[1]?.status).toBe("pending");
		expect(s[1]?.text).toBe("unchanged");
	});

	test("clear empties list", async () => {
		const host = makeHost();
		registerTodo(host.pi);
		await host.emit("session_start", {}, { sessionManager: host.sessionManager });
		await run(host.execute, { action: "set", items: "alpha\nbravo" });
		const result = await run(host.execute, { action: "clear" });
		expect(text(result)).toContain("Todos cleared");
		// next list should show empty
		const list = await run(host.execute, { action: "list" });
		expect(text(list)).toBe("(no todos)");
	});

	test("clear resets id counter", async () => {
		const host = makeHost();
		registerTodo(host.pi);
		await host.emit("session_start", {}, { sessionManager: host.sessionManager });
		await run(host.execute, { action: "set", items: "alpha\nbravo\ncharlie" });
		await run(host.execute, { action: "clear" });
		const result = await run(host.execute, { action: "set", items: "new" });
		expect(text(result)).toContain("○ 1. new");
	});

	test("unknown action returns error", async () => {
		const host = makeHost();
		registerTodo(host.pi);
		await host.emit("session_start", {}, { sessionManager: host.sessionManager });
		const result = await run(host.execute, { action: "bogus" });
		expect(result.isError).toBe(true);
		expect(text(result)).toContain("Unknown action");
	});

	test("all status glyphs render correctly", async () => {
		const host = makeHost();
		registerTodo(host.pi);
		await host.emit("session_start", {}, { sessionManager: host.sessionManager });
		await run(host.execute, { action: "set", items: "a\nb\nc\nd" });
		// Open id 2 first (cascade-closes nothing earlier we assert on), then set
		// the others directly so each glyph is exercised without cascade interfering.
		await run(host.execute, { action: "update", id: 2, status: "in_progress" });
		await run(host.execute, { action: "update", id: 1, status: "pending" });
		await run(host.execute, { action: "update", id: 3, status: "done" });
		await run(host.execute, { action: "update", id: 4, status: "blocked" });
		const out = text(await run(host.execute, { action: "list" }));
		expect(out).toContain("○ 1. a");
		expect(out).toContain("◐ 2. b");
		expect(out).toContain("● 3. c");
		expect(out).toContain("⊘ 4. d");
		expect(out).toContain("Todos 1/4 done");
	});
});

// ─── Persistence ────────────────────────────────────────────────────────────

describe("persistence", () => {
	type AppendCall = { type: string; data: unknown };
	test("set persists todos", async () => {
		const host = makeHost();
		registerTodo(host.pi);
		await host.emit("session_start", {}, { sessionManager: host.sessionManager });
		host.appendCalls.length = 0;
		await run(host.execute, { action: "set", items: "alpha\nbravo" });
		expect(host.appendCalls.length).toBe(1);
		const ac0 = host.appendCalls[0] as AppendCall;
		expect(ac0.type).toBe("todo-state");
		const data = ac0.data as {
			todos: Array<{ id: number; text: string; status: string }>;
			nextTodoId: number;
		};
		expect(data.todos).toHaveLength(2);
		expect(data.nextTodoId).toBe(3);
	});

	test("add persists todos", async () => {
		const host = makeHost();
		registerTodo(host.pi);
		await host.emit("session_start", {}, { sessionManager: host.sessionManager });
		await run(host.execute, { action: "set", items: "alpha" });
		host.appendCalls.length = 0;
		await run(host.execute, { action: "add", items: "bravo" });
		expect(host.appendCalls.length).toBe(1);
	});

	test("update persists todos", async () => {
		const host = makeHost();
		registerTodo(host.pi);
		await host.emit("session_start", {}, { sessionManager: host.sessionManager });
		await run(host.execute, { action: "set", items: "alpha" });
		host.appendCalls.length = 0;
		await run(host.execute, { action: "update", id: 1, status: "done" });
		expect(host.appendCalls.length).toBe(1);
	});

	test("clear persists", async () => {
		const host = makeHost();
		registerTodo(host.pi);
		await host.emit("session_start", {}, { sessionManager: host.sessionManager });
		await run(host.execute, { action: "set", items: "alpha" });
		host.appendCalls.length = 0;
		await run(host.execute, { action: "clear" });
		expect(host.appendCalls.length).toBe(1);
		const data = (host.appendCalls[0] as AppendCall).data as {
			todos: Array<unknown>;
			nextTodoId: number;
		};
		expect(data.todos).toEqual([]);
		expect(data.nextTodoId).toBe(1);
	});
});

// ─── Session restore ────────────────────────────────────────────────────────

describe("restore", () => {
	test("restores todos from last todo-state entry", async () => {
		const host = makeHost([
			{
				type: "custom",
				customType: "todo-state",
				data: {
					todos: [{ id: 1, text: "restored", status: "done" }],
					nextTodoId: 2,
				},
			},
		]);
		registerTodo(host.pi);
		await host.emit("session_start", {}, { sessionManager: host.sessionManager });
		const result = await run(host.execute, { action: "list" });
		expect(text(result)).toContain("● 1. restored");
		expect(text(result)).toContain("Todos 1/1 done");
	});

	test("restores nextTodoId so new items continue sequence", async () => {
		const host = makeHost([
			{
				type: "custom",
				customType: "todo-state",
				data: {
					todos: [{ id: 5, text: "existing", status: "pending" }],
					nextTodoId: 6,
				},
			},
		]);
		registerTodo(host.pi);
		await host.emit("session_start", {}, { sessionManager: host.sessionManager });
		const result = await run(host.execute, { action: "add", items: "new" });
		expect(text(result)).toContain("○ 6. new");
	});

	test("restores nextTodoId from max id when nextTodoId missing", async () => {
		const host = makeHost([
			{
				type: "custom",
				customType: "todo-state",
				data: {
					todos: [
						{ id: 3, text: "old", status: "done" },
						{ id: 7, text: "newer", status: "pending" },
					],
				},
			},
		]);
		registerTodo(host.pi);
		await host.emit("session_start", {}, { sessionManager: host.sessionManager });
		const result = await run(host.execute, { action: "add", items: "next" });
		expect(text(result)).toContain("○ 8. next");
	});

	test("ignores non-todo-state entries", async () => {
		const host = makeHost([
			{ type: "message", data: "hello" },
			{ type: "custom", customType: "other-thing", data: {} },
			{
				type: "custom",
				customType: "todo-state",
				data: {
					todos: [{ id: 1, text: "real", status: "pending" }],
					nextTodoId: 2,
				},
			},
		]);
		registerTodo(host.pi);
		await host.emit("session_start", {}, { sessionManager: host.sessionManager });
		const result = await run(host.execute, { action: "list" });
		expect(text(result)).toContain("○ 1. real");
	});

	test("no todo-state entries starts empty", async () => {
		const host = makeHost([{ type: "message", data: "hello" }]);
		registerTodo(host.pi);
		await host.emit("session_start", {}, { sessionManager: host.sessionManager });
		const result = await run(host.execute, { action: "list" });
		expect(text(result)).toBe("(no todos)");
	});

	test("empty entries list starts empty", async () => {
		const host = makeHost([]);
		registerTodo(host.pi);
		await host.emit("session_start", {}, { sessionManager: host.sessionManager });
		const result = await run(host.execute, { action: "list" });
		expect(text(result)).toBe("(no todos)");
	});

	test("restore with empty todos array works", async () => {
		const host = makeHost([
			{
				type: "custom",
				customType: "todo-state",
				data: { todos: [], nextTodoId: 1 },
			},
		]);
		registerTodo(host.pi);
		await host.emit("session_start", {}, { sessionManager: host.sessionManager });
		const result = await run(host.execute, { action: "list" });
		expect(text(result)).toBe("(no todos)");
	});
});

// ─── Skip-guard ─────────────────────────────────────────────────────────────────────

describe("skip-guard on marking done", () => {
	test("warns when marking a later item done with earlier pending items", async () => {
		const host = makeHost();
		registerTodo(host.pi);
		await host.emit("session_start", {}, { sessionManager: host.sessionManager });
		await run(host.execute, { action: "set", items: "a\nb\nc\nd" });
		// Mark items 1 and 4 done, leaving 2 and 3 pending
		await run(host.execute, { action: "update", id: 1, status: "done" });
		const result = await run(host.execute, { action: "update", id: 4, status: "done" });
		const out = text(result);
		expect(out).toContain("\u26a0 Earlier items still incomplete");
		expect(out).toContain("#2 (b)");
		expect(out).toContain("#3 (c)");
		expect(out).toContain("Mark each done or blocked before proceeding");
	});

	test("no warning when all earlier items are done", async () => {
		const host = makeHost();
		registerTodo(host.pi);
		await host.emit("session_start", {}, { sessionManager: host.sessionManager });
		await run(host.execute, { action: "set", items: "a\nb\nc" });
		await run(host.execute, { action: "update", id: 1, status: "done" });
		await run(host.execute, { action: "update", id: 2, status: "done" });
		const result = await run(host.execute, { action: "update", id: 3, status: "done" });
		expect(text(result)).not.toContain("\u26a0");
	});

	test("no warning when marking the first item done", async () => {
		const host = makeHost();
		registerTodo(host.pi);
		await host.emit("session_start", {}, { sessionManager: host.sessionManager });
		await run(host.execute, { action: "set", items: "a\nb" });
		const result = await run(host.execute, { action: "update", id: 1, status: "done" });
		expect(text(result)).not.toContain("\u26a0");
	});

	test("no warning when earlier items are blocked (only pending/in_progress trigger)", async () => {
		const host = makeHost();
		registerTodo(host.pi);
		await host.emit("session_start", {}, { sessionManager: host.sessionManager });
		await run(host.execute, { action: "set", items: "a\nb\nc" });
		await run(host.execute, { action: "update", id: 1, status: "blocked" });
		await run(host.execute, { action: "update", id: 2, status: "done" });
		const result = await run(host.execute, { action: "update", id: 3, status: "done" });
		// blocked is an explicit decision, not incomplete — no warning
		expect(text(result)).not.toContain("\u26a0");
	});

	test("warns about in_progress items too (not just pending)", async () => {
		const host = makeHost();
		registerTodo(host.pi);
		await host.emit("session_start", {}, { sessionManager: host.sessionManager });
		await run(host.execute, { action: "set", items: "a\nb\nc" });
		await run(host.execute, { action: "update", id: 1, status: "in_progress" });
		// Mark item 3 done while item 1 is still in_progress
		const result = await run(host.execute, { action: "update", id: 3, status: "done" });
		const out = text(result);
		expect(out).toContain("\u26a0");
		expect(out).toContain("#1 (a)");
	});

	test("no skip-guard on in_progress (only on done)", async () => {
		// in_progress uses cascade-close instead, which is different behavior
		const host = makeHost();
		registerTodo(host.pi);
		await host.emit("session_start", {}, { sessionManager: host.sessionManager });
		await run(host.execute, { action: "set", items: "a\nb\nc" });
		const result = await run(host.execute, { action: "update", id: 3, status: "in_progress" });
		// Should cascade-close, not warn
		expect(text(result)).not.toContain("\u26a0");
		const s = snap(result);
		expect(s[1]?.status).toBe("done"); // cascade-closed
		expect(s[2]?.status).toBe("done");
	});
});

// ─── Unordered lists (ordered:false) ────────────────────────────────────

describe("unordered lists", () => {
	test("ordered:false opening a later item does NOT cascade-close earlier ones", async () => {
		const host = makeHost();
		registerTodo(host.pi);
		await host.emit("session_start", {}, { sessionManager: host.sessionManager });
		await run(host.execute, { action: "set", items: "a\nb\nc", ordered: false });
		const result = await run(host.execute, { action: "update", id: 3, status: "in_progress" });
		// Earlier items stay pending — no silent completion.
		const s = snap(result);
		expect(s[1]?.status).toBe("pending");
		expect(s[2]?.status).toBe("pending");
		expect(s[3]?.status).toBe("in_progress");
	});

	test("ordered:false marking a later item done does NOT warn about earlier ones", async () => {
		const host = makeHost();
		registerTodo(host.pi);
		await host.emit("session_start", {}, { sessionManager: host.sessionManager });
		await run(host.execute, { action: "set", items: "a\nb\nc", ordered: false });
		const result = await run(host.execute, { action: "update", id: 3, status: "done" });
		expect(text(result)).not.toContain("\u26a0");
	});

	test("defaults to ordered (cascade-close) when ordered omitted", async () => {
		const host = makeHost();
		registerTodo(host.pi);
		await host.emit("session_start", {}, { sessionManager: host.sessionManager });
		await run(host.execute, { action: "set", items: "a\nb\nc" });
		const result = await run(host.execute, { action: "update", id: 3, status: "in_progress" });
		expect(snap(result)[1]?.status).toBe("done"); // cascade-closed to done
	});

	test("ordered flag persists and restores", async () => {
		const host = makeHost();
		registerTodo(host.pi);
		await host.emit("session_start", {}, { sessionManager: host.sessionManager });
		host.appendCalls.length = 0;
		await run(host.execute, { action: "set", items: "a\nb", ordered: false });
		const data = host.appendCalls[0]?.data as { ordered?: boolean };
		expect(data.ordered).toBe(false);

		// Restore into a fresh host and confirm cascade stays disabled.
		delete (globalThis as { __pixOnce?: WeakMap<object, Set<string>> }).__pixOnce;
		const host2 = makeHost([
			{
				type: "custom",
				customType: "todo-state",
				data: {
					todos: [
						{ id: 1, text: "a", status: "pending" },
						{ id: 2, text: "b", status: "pending" },
					],
					nextTodoId: 3,
					ordered: false,
				},
			},
		]);
		registerTodo(host2.pi);
		await host2.emit("session_start", {}, { sessionManager: host2.sessionManager });
		const result = await run(host2.execute, { action: "update", id: 2, status: "in_progress" });
		expect(snap(result)[1]?.status).toBe("pending"); // NOT cascade-closed
	});
});

// ─── Turn-based reminder ────────────────────────────────────────────────────────────

describe("turn-based todo reminder", () => {
	test("injects reminder every 10 turns when incomplete items exist", async () => {
		const host = makeHost();
		registerTodo(host.pi);
		await host.emit("session_start", {}, { sessionManager: host.sessionManager });
		await run(host.execute, { action: "set", items: "a\nb" });

		// Simulate 10 turns — only the 10th should inject
		for (let i = 1; i <= 9; i++) {
			const result = await host.emit("before_agent_start", { systemPrompt: "base" });
			// before_agent_start returns undefined when no injection
			expect(result).toBeUndefined();
		}
		// 10th turn recites the list as a visible message; the system prompt is untouched
		const result = (await host.emit("before_agent_start", { systemPrompt: "base" })) as {
			systemPrompt?: string;
			message: { customType: string; content: string; display: boolean };
		};
		expect(result.systemPrompt).toBeUndefined();
		expect(result.message).toEqual({
			customType: "pix-todo-reminder",
			content: expect.stringMatching(
				/^Todo reminder[\s\S]*1\. a[\s\S]*2\. b[\s\S]*todo\(action:'list'\)/,
			),
			display: true,
		});
	});

	test("counts only user prompts, not triggerTurn runs", async () => {
		const host = makeHost();
		registerTodo(host.pi);
		await host.emit("session_start", {}, { sessionManager: host.sessionManager });
		await run(host.execute, { action: "set", items: "a" });

		for (let i = 1; i <= 9; i++) {
			await host.emit("before_agent_start", { systemPrompt: "base", messageType: "user" });
			const custom = await host.emit("before_agent_start", {
				systemPrompt: "base",
				messageType: "custom",
			});
			expect(custom).toBeUndefined();
		}
		const result = await host.emit("before_agent_start", {
			systemPrompt: "base",
			messageType: "user",
		});
		expect((result as { message: { content: string } }).message.content).toContain("Todo reminder");
	});

	test("does not inject when no todos exist", async () => {
		const host = makeHost();
		registerTodo(host.pi);
		await host.emit("session_start", {}, { sessionManager: host.sessionManager });

		for (let i = 1; i <= 10; i++) {
			const result = await host.emit("before_agent_start", { systemPrompt: "base" });
			expect(result).toBeUndefined();
		}
	});

	test("does not inject when all items are done", async () => {
		const host = makeHost();
		registerTodo(host.pi);
		await host.emit("session_start", {}, { sessionManager: host.sessionManager });
		await run(host.execute, { action: "set", items: "a" });
		await run(host.execute, { action: "update", id: 1, status: "done" });

		for (let i = 1; i <= 10; i++) {
			const result = await host.emit("before_agent_start", { systemPrompt: "base" });
			expect(result).toBeUndefined();
		}
	});
});

describe("renderTodoLines (colored TUI render)", () => {
	const items: TodoItem[] = [
		{ id: 1, text: "alpha", status: "done" },
		{ id: 2, text: "bravo", status: "in_progress" },
		{ id: 3, text: "charlie", status: "pending" },
		{ id: 4, text: "delta", status: "blocked" },
	];

	test("empty list renders muted placeholder in the body column", () => {
		expect(renderTodoLines([], tagTheme)).toBe(`${BODY_PAD}[muted](no todos)[/]`);
	});

	test("colors each card cell by status (glyph + body one unit)", () => {
		const out = renderTodoLines(items, tagTheme);
		// Cards are padded cells colored as a whole; assert the tint wraps each card
		// body (glyph-agnostic — glyph codepoint comes from the icon catalog/mode).
		expect(out).toMatch(/\[success\][^\n]*alpha/); // done card success
		expect(out).toMatch(/<b>\[accent\][^\n]*bravo[^\n]*<\/b>/); // in_progress bold+accent
		expect(out).toMatch(/\[text\][^\n]*charlie/); // pending card white (text)
		expect(out).toMatch(/\[error\][^\n]*delta/); // blocked card error
	});

	test("renders a header row with one column per status", () => {
		const out = renderTodoLines(items, tagTheme);
		expect(out).toContain("To Do (1)");
		expect(out).toContain("In Progress (1)");
		expect(out).toContain("Blocked (1)");
		expect(out).toContain("Done (1)");
	});
});

describe("todo card layout", () => {
	test("uses the self-rendered shell so the compact checkmark has no leading space", () => {
		const host = makeHost();
		registerTodo(host.pi);
		expect(host.renderShell).toBe("self");
	});

	test("shows the todo <action> title while open, empty once collapsed", () => {
		const host = makeHost();
		registerTodo(host.pi);
		// Open card: title + action visible.
		const open = host.renderCall({ action: "set" }, tagTheme, { state: {}, expanded: false });
		expect(open.render(80).join("\n")).toContain("todo");
		expect(open.render(80).join("\n")).toContain("set");
		// Collapsed card: call row hides so the summary row is the only line.
		const closed = host.renderCall({ action: "set" }, tagTheme, {
			state: { collapsed: true },
			expanded: false,
		});
		expect(closed.render(80).join("\n")).toBe("");
	});

	test("expanded mode restores a collapsed checklist", async () => {
		const host = makeHost();
		registerTodo(host.pi);
		await host.emit("session_start", {}, { sessionManager: host.sessionManager });
		const result = await run(host.execute, { action: "set", items: "alpha\nbravo" });
		const rendered = host
			.render(result, { expanded: true }, tagTheme, {
				state: { collapsed: true },
				invalidate: () => {},
			})
			.render(80)
			.join("\n");

		expect(rendered).toContain("alpha");
		expect(rendered).toContain("[text]○ alpha"); // pending card, no id number
		expect(rendered).not.toContain("[success]✓ [/] [toolTitle]<b>todo</b>[/]");
		expect(rendered.split("\n").at(-1)).toBe(`[success]${"─".repeat(80)}[/]`);
	});

	test("opening a new todo card collapses the previously open one", async () => {
		const host = makeHost();
		registerTodo(host.pi);
		await host.emit("session_start", {}, { sessionManager: host.sessionManager });
		const r1 = await run(host.execute, { action: "set", items: "a" });
		const r2 = await run(host.execute, { action: "add", items: "b" });

		// Card 1 renders open (not yet collapsed).
		let invalidated1 = false;
		const state1 = { collapsed: false } as { collapsed?: boolean };
		host.render(r1, { expanded: false }, tagTheme, {
			state: state1,
			invalidate: () => {
				invalidated1 = true;
			},
		});
		expect(state1.collapsed).toBe(false);

		// Card 2 renders open → it claims focus and collapses card 1.
		const state2 = { collapsed: false } as { collapsed?: boolean };
		host.render(r2, { expanded: false }, tagTheme, {
			state: state2,
			invalidate: () => {},
		});
		expect(state1.collapsed).toBe(true); // previous card force-collapsed
		expect(invalidated1).toBe(true); // and re-rendered
		expect(state2.collapsed).toBe(false); // newest stays open
	});

	test("failed todo actions render their exact error", async () => {
		const host = makeHost();
		registerTodo(host.pi);
		await host.emit("session_start", {}, { sessionManager: host.sessionManager });
		const result = await run(host.execute, { action: "update", id: 99, status: "done" });
		const rendered = host
			.render(result, { expanded: false }, tagTheme, {
				state: { collapsed: true },
				invalidate: () => {},
			})
			.render(80)
			.join("\n")
			.trimEnd();

		expect(rendered.split("\n")[0]).toContain("No todo with id 99.");
		expect(rendered.split("\n")).toHaveLength(1);
		expect(rendered).toContain("[error]");
		expect(rendered).toContain("No todo with id 99.");
	});

	test("a collapsed result is exactly one shared-style line", async () => {
		const host = makeHost();
		registerTodo(host.pi);
		await host.emit("session_start", {}, { sessionManager: host.sessionManager });
		await run(host.execute, { action: "set", items: "foundation\ntodo renderer" });
		const result = await run(host.execute, { action: "update", id: 1, status: "done" });
		const activeResult = await run(host.execute, {
			action: "update",
			id: 2,
			status: "in_progress",
		});
		const lines = host
			.render(activeResult, { expanded: false }, tagTheme, {
				state: { collapsed: true },
				invalidate: () => {},
			})
			.render(120);

		expect(result.details).toBeDefined();
		expect(lines).toHaveLength(1);
		expect(lines[0]?.trimEnd()).toBe(
			"[success]✓ [/] [toolTitle]<b>todo</b>[/] [dim]#2 todo renderer[/] [muted]·[/] [muted]1/2 done[/]",
		);
	});
	test("collapsed long task stays on one line and reflows on resize", async () => {
		const host = makeHost();
		registerTodo(host.pi);
		await host.emit("session_start", {}, { sessionManager: host.sessionManager });
		await run(host.execute, { action: "set", items: "Long Unicode 界e\u0301🙂 task ".repeat(60) });
		const result = await run(host.execute, { action: "update", id: 1, status: "in_progress" });
		const theme = { fg: (_key: string, text: string) => text, bold: (text: string) => text };
		const component = host.render(result, { expanded: false }, theme, {
			state: { collapsed: true },
			invalidate() {},
		});
		for (const width of [35, 60, 90]) {
			const rows = component.render(width);
			expect(rows).toHaveLength(1);
			expect(rows[0]?.trimEnd()).toMatch(/^✓\s+todo #1 .* · 0\/1 done$/);
		}
	});
});

describe("renderResult snapshot isolation", () => {
	test("successful results carry immutable snapshots", async () => {
		const host = makeHost();
		registerTodo(host.pi);
		await host.emit("session_start", {}, { sessionManager: host.sessionManager });
		const original = await run(host.execute, { action: "set", items: "alpha\nbravo" });
		await run(host.execute, { action: "set", items: "changed" });

		const details = original.details as { snapshot: TodoItem[] };
		expect(details.snapshot.map((item) => item.text)).toEqual(["alpha", "bravo"]);
		const rendered = host
			.render(original, { expanded: true }, tagTheme, {
				state: {},
				invalidate: () => {},
			})
			.render(80)
			.join("\n");
		expect(rendered).toContain("alpha");
		expect(rendered).toContain("bravo");
		expect(rendered).not.toContain("changed");
	});
});

describe("renderTodoSummaryLine (collapsed one-liner)", () => {
	test("empty list renders a compact tool row", () => {
		expect(renderTodoSummaryLine([], tagTheme)).toBe(
			"[success]✓ [/] [toolTitle]<b>todo</b>[/] [dim]empty[/]",
		);
	});

	test("uses warning status when work is blocked", () => {
		const items: TodoItem[] = [{ id: 1, text: "Need approval", status: "blocked" }];
		expect(renderTodoSummaryLine(items, tagTheme)).toBe(
			"[warning]⚠ [/] [toolTitle]<b>todo</b>[/] [dim]checklist[/] [muted]·[/] [muted]0/1 done · 1 blocked[/]",
		);
	});

	test("renders active work and progress in one row", () => {
		const items: TodoItem[] = [
			{ id: 1, text: "a", status: "done" },
			{ id: 2, text: "b", status: "in_progress" },
		];
		expect(renderTodoSummaryLine(items, tagTheme)).toBe(
			"[success]✓ [/] [toolTitle]<b>todo</b>[/] [dim]#2 b[/] [muted]·[/] [muted]1/2 done[/]",
		);
	});
});

test("W1 capture: registered todo boards and self shell", async () => {
	const fixture = await withUiFixture();
	try {
		const host = makeHost();
		registerTodo(host.pi);
		const theme = roleTheme();
		const call = (collapsed: boolean) =>
			host.renderCall({ action: "set" }, theme, { state: { collapsed }, expanded: false });
		expect(captureRows(call(false), { width: 80, surface: "component" })).toMatchSnapshot(
			"open call",
		);
		expect(captureRows(call(true), { width: 80, surface: "host-self" })).toMatchSnapshot(
			"hidden call",
		);
		const empty = await run(host.execute, { action: "list" });
		await run(host.execute, {
			action: "set",
			items: "Pending card with a long description\nSecond pending\nActive\nDone\nBlocked",
			ordered: false,
		});
		const mixed = await run(host.execute, {
			action: "update",
			updates: "3:in_progress,4:done,5:blocked",
		});
		const failed = await run(host.execute, { action: "update", id: 99, status: "done" });
		for (const [name, result, expanded, isPartial] of [
			["empty", empty, false, false],
			["mixed", mixed, false, false],
			["expanded", mixed, true, false],
			["partial", mixed, false, true],
			["error", failed, false, false],
		] as const) {
			const component = host.render(result, { expanded, isPartial }, theme, {
				state: {},
				invalidate() {},
			});
			expect(captureRows(component, { width: 80, surface: "host-self" })).toMatchSnapshot(name);
		}
		fixture.setWidth(120);
		expect(
			captureRows(host.render(mixed, { expanded: true }, theme, { state: {}, invalidate() {} }), {
				width: 120,
				surface: "host-self",
			}),
		).toMatchSnapshot("wide board");
		await fixture.runtime.update(collapseSection, { enabled: true });
		for (const [name, result] of [
			["empty summary", empty],
			["active summary", mixed],
			[
				"blocked summary",
				await run(host.execute, { action: "update", updates: "1:done,2:done,3:done" }),
			],
			["complete summary", await run(host.execute, { action: "update", id: 5, status: "done" })],
		] as const) {
			const component = host.render(result, { expanded: false }, theme, {
				state: { collapsed: true },
				invalidate() {},
			});
			expect(captureRows(component, { width: 80, surface: "host-self" })).toMatchSnapshot(name);
		}
	} finally {
		await fixture.restore();
	}
});

// ─── Wiring ─────────────────────────────────────────────────────────────────

test("registers the tool before its events, in a fixed order", () => {
	const order: string[] = [];
	registerTodo({
		registerTool: (def: { name: string }) => order.push(`tool:${def.name}`),
		on: (event: string) => order.push(event),
	} as never);
	expect(order).toEqual([
		"tool:todo",
		"agent_end",
		"agent_settled",
		"before_agent_start",
		"session_start",
		"session_shutdown",
	]);
});

test("a new session restarts the turn-based reminder count", async () => {
	const host = makeHost();
	registerTodo(host.pi);
	await run(host.execute, { action: "set", items: "alpha" });
	for (let i = 0; i < 9; i++) await host.emit("before_agent_start", {});
	await host.emit("session_start", {}, { sessionManager: host.sessionManager });
	await run(host.execute, { action: "set", items: "alpha" });
	expect(await host.emit("before_agent_start", {})).toBeUndefined();
});

test("a non-TUI session withdraws the todo tool", async () => {
	const exposures: unknown[] = [];
	let start!: (event: unknown, ctx: unknown) => unknown;
	registerTodo({
		registerTool: (tool: { exposure?: string }) => exposures.push(tool.exposure),
		on: (name: string, handler: typeof start) => {
			if (name === "session_start") start = handler;
		},
	} as never);
	await start({}, { mode: "rpc", ui: {}, sessionManager: { getEntries: () => [] } });
	expect(exposures).toEqual([undefined, "hidden"]);
});
