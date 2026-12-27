/** Characterisation of the registered compaction handlers. */
import { afterEach, describe, expect, it, spyOn } from "bun:test";
import * as ai from "@xynogen/pix-data/ai";
import registerCompaction, { formatFileLists } from "../src/compaction.ts";

type Handler = (event: unknown, ctx: unknown) => unknown;

function register() {
	const names: string[] = [];
	const handlers = new Map<string, Handler>();
	const sent: unknown[][] = [];
	let sendError: Error | undefined;
	const pi = {
		on: (name: string, fn: Handler) => {
			names.push(name);
			handlers.set(name, fn);
		},
		getThinkingLevel: () => "high",
		sendUserMessage: (...args: unknown[]) => {
			if (sendError) throw sendError;
			sent.push(args);
		},
	};
	registerCompaction(pi as unknown as Parameters<typeof registerCompaction>[0]);
	const run = (name: string, event: unknown, ctx: unknown) => handlers.get(name)?.(event, ctx);
	const failSend = (error: Error) => {
		sendError = error;
	};
	return { names, run, sent, failSend };
}

const spies: Array<{ mockRestore(): void }> = [];
afterEach(() => {
	for (const s of spies.splice(0)) s.mockRestore();
});

it("registers its handlers in a fixed order", () => {
	expect(register().names).toEqual([
		"session_before_compact",
		"agent_before_settle",
		"agent_settled",
	]);
});

describe("session_before_compact", () => {
	const usage = { input: 1, output: 2 };
	const reply = (stopReason: string, text: string) => ({
		stopReason,
		usage,
		content: [{ type: "text", text }],
	});

	function setup(auth: unknown = { ok: true, apiKey: "k", headers: { h: "1" }, env: {} }) {
		const notices: Array<[string, string]> = [];
		const controller = new AbortController();
		const ctx = {
			model: { id: "m1", reasoning: true },
			modelRegistry: { getApiKeyAndHeaders: async () => auth },
			ui: { notify: (m: string, level: string) => notices.push([m, level]) },
		};
		const event = {
			reason: "manual",
			signal: controller.signal,
			customInstructions: "focus",
			preparation: {
				messagesToSummarize: [{ role: "user", content: "hello there", timestamp: 1 }],
				turnPrefixMessages: [],
				previousSummary: `old${formatFileLists(["a.ts"], [])}`,
				fileOps: { read: new Set<string>(), written: new Set(["b.ts"]), edited: new Set() },
				firstKeptEntryId: "keep-1",
				tokensBefore: 1234,
			},
		};
		return { notices, controller, ctx, event };
	}
	function complete(impl: (...args: unknown[]) => Promise<unknown>) {
		const spy = spyOn(ai, "completeSimple").mockImplementation(impl as typeof ai.completeSimple);
		spies.push(spy);
		return spy;
	}

	it("falls back without a model or without auth", async () => {
		const spy = complete(async () => reply("stop", "s"));
		const { run } = register();
		const noModel = setup();
		expect(
			await run("session_before_compact", noModel.event, { ...noModel.ctx, model: undefined }),
		).toBeUndefined();
		const noAuth = setup({ ok: false, error: "nope" });
		expect(await run("session_before_compact", noAuth.event, noAuth.ctx)).toBeUndefined();
		expect(noAuth.notices).toEqual([["Compaction: auth failed (nope); using built-in", "warning"]]);
		expect(spy).not.toHaveBeenCalled();
	});

	it("returns the summary with file lists and passes the request through", async () => {
		const spy = complete(async () => reply("stop", "  SUMMARY \n"));
		const { run } = register();
		const { ctx, event, notices } = setup();
		expect(await run("session_before_compact", event, ctx)).toEqual({
			compaction: {
				summary: `SUMMARY${formatFileLists(["a.ts"], ["b.ts"])}`,
				firstKeptEntryId: "keep-1",
				tokensBefore: 1234,
				usage,
				details: { readFiles: ["a.ts"], modifiedFiles: ["b.ts"] },
			},
		});
		expect(notices).toEqual([
			[
				`Compaction (manual): summarizing 1 msgs / ${(1234).toLocaleString()} tok with m1 (thinking high)`,
				"info",
			],
		]);
		const [model, context, options] = spy.mock.calls[0] as unknown as [
			unknown,
			{ systemPrompt: string; messages: Array<{ content: Array<{ text: string }> }> },
			Record<string, unknown>,
		];
		expect(model).toBe(ctx.model);
		expect(context.systemPrompt).toStartWith("You are a context summarization assistant.");
		const prompt = context.messages[0]?.content[0]?.text;
		expect(prompt).toStartWith("<conversation>\n[User]: hello there\n</conversation>");
		expect(prompt).toContain("<previous-summary>\nold\n</previous-summary>");
		expect(prompt).toEndWith("Additional focus: focus");
		expect(options).toEqual({
			apiKey: "k",
			headers: { h: "1" },
			env: {},
			signal: event.signal,
			cacheRetention: "none",
			reasoning: "high",
		});
	});

	it("falls back on a truncated, empty, or thrown response", async () => {
		const cases: Array<[() => Promise<unknown>, string, string]> = [
			[
				async () => reply("length", "x"),
				"Compaction: summary failed (hit the output limit; summary incomplete); using built-in",
				"warning",
			],
			[async () => reply("stop", "  "), "Compaction: empty summary; using built-in", "warning"],
			[
				async () => {
					throw new Error("boom");
				},
				"Compaction failed (boom); using built-in",
				"error",
			],
		];
		for (const [impl, message, level] of cases) {
			const spy = complete(impl);
			const { run } = register();
			const { ctx, event, notices } = setup();
			expect(await run("session_before_compact", event, ctx)).toBeUndefined();
			expect(notices.at(-1)).toEqual([message, level]);
			spy.mockRestore();
		}
	});

	it("stays silent when cancelled", async () => {
		const { run } = register();
		const { ctx, event, notices, controller } = setup();
		complete(async () => {
			controller.abort();
			return reply("stop", "late");
		});
		expect(await run("session_before_compact", event, ctx)).toBeUndefined();
		expect(notices).toHaveLength(1);
	});
});

describe("agent_before_settle trim", () => {
	it("appends trims after existing entries and skips non-editable ones", () => {
		const big = "x".repeat(100_000);
		const entry = (id: string, type: string, role: string) => ({
			sourceEntry: { id, type },
			messages: [{ role, content: big }],
		});
		const notices: string[] = [];
		const out = register().run(
			"agent_before_settle",
			{
				entries: ["prior"],
				context: {
					contextEntries: [
						entry("u", "message", "user"),
						entry("a", "message", "assistant"),
						entry("c", "custom_message", "custom"),
						entry("s", "compaction", "user"),
					],
				},
			},
			{
				cwd: "/repo",
				getContextUsage: () => ({ tokens: 10_000_000, contextWindow: 1_000_000 }),
				ui: { notify: (m: string) => notices.push(m) },
			},
		) as { entries: Array<string | { targetId: string }> };
		expect(out.entries.map((e) => (typeof e === "string" ? e : e.targetId))).toEqual([
			"prior",
			"u",
			"c",
		]);
		expect(notices[0]).toStartWith(
			"Compaction: masked 0 stale read(s), trimmed 2 oversized message(s) (~",
		);
	});
});

describe("agent_settled", () => {
	type Callbacks = {
		onComplete(result: { estimatedTokensAfter?: number }): void;
		onError(error: Error): void;
	};
	function setup(idle = true) {
		const harness = register();
		const notices: Array<[string, string]> = [];
		const compacts: Callbacks[] = [];
		const ctx = {
			getContextUsage: () => ({ tokens: 10_000_000, contextWindow: 1_000_000 }),
			ui: { notify: (m: string, level: string) => notices.push([m, level]) },
			compact: (c: Callbacks) => compacts.push(c),
			isIdle: () => idle,
			hasPendingMessages: () => false,
		};
		const settle = () => harness.run("agent_settled", { aborted: false }, ctx);
		return { ...harness, notices, compacts, settle };
	}
	const tick = () => new Promise((r) => setTimeout(r, 5));

	it("does not overlap, then nudges an idle agent on a later macrotask", async () => {
		const t = setup();
		t.settle();
		t.settle();
		expect(t.compacts).toHaveLength(1);
		expect(t.notices[0]?.[0]).toStartWith("Compaction: ");
		expect(t.notices[0]?.[0]).toEndWith("floor) — compacting");
		t.compacts[0]?.onComplete({ estimatedTokensAfter: 10 });
		expect(t.sent).toEqual([]);
		await tick();
		expect(t.notices.at(-1)).toEqual(["Compaction: resuming task", "info"]);
		expect(t.sent).toEqual([
			[expect.stringMatching(/^Context was just compacted\./), { deliverAs: "followUp" }],
		]);
		t.settle();
		expect(t.compacts).toHaveLength(2);
	});

	it("skips the nudge when busy and reports a failed send", async () => {
		const busy = setup(false);
		busy.settle();
		busy.compacts[0]?.onComplete({});
		await tick();
		expect(busy.sent).toEqual([]);
		expect(busy.notices.at(-1)).toEqual([
			"Compaction: resume nudge skipped (your prompt is in flight)",
			"info",
		]);
		const stale = setup();
		stale.failSend(new Error("stale ctx"));
		stale.settle();
		stale.compacts[0]?.onComplete({});
		await tick();
		expect(stale.notices.at(-1)).toEqual([
			"Compaction: resume nudge skipped (stale ctx)",
			"warning",
		]);
	});

	it("latches off when the result is still over the threshold", async () => {
		const t = setup();
		t.settle();
		t.compacts[0]?.onComplete({ estimatedTokensAfter: 10_000_000 });
		await tick();
		t.settle();
		expect(t.compacts).toHaveLength(1);
		expect(t.sent).toEqual([]);
		expect(t.notices.at(-1)?.[0]).toEndWith("auto-trigger disabled for this session");
	});

	it("latches off only when there is nothing to compact", () => {
		const t = setup();
		t.settle();
		t.compacts[0]?.onError(new Error("network"));
		t.settle();
		expect(t.compacts).toHaveLength(2);
		t.compacts[1]?.onError(new Error("Nothing to compact"));
		t.settle();
		expect(t.compacts).toHaveLength(2);
		expect(t.notices.at(-1)?.[0]).toContain("nothing older to summarize");
	});
});
