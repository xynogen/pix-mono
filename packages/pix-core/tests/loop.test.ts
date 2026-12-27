import { test } from "bun:test";
import assert from "node:assert/strict";
import type { ExtensionAPI } from "@xynogen/pix-runtime/host";
import registerLoop from "../src/loop.ts";

function fixture() {
	const handlers = new Map<string, (event: unknown, ctx: unknown) => unknown>();
	const summaries: unknown[] = [];
	const statuses: Array<string | undefined> = [];
	const ctx = {
		isIdle: () => true,
		ui: {
			setWidget: (
				_id: string,
				content?: (tui: unknown, theme: unknown) => { render(width: number): string[] },
				options?: { placement?: string },
			) => {
				assert.equal(options?.placement, "aboveEditor");
				const theme = { fg: (_role: string, text: string) => text, bold: (text: string) => text };
				statuses.push(content?.({}, theme).render(80).at(-1)?.split("│ ")[1]?.trim());
			},
		},
	};
	const emit = (name: string, event: unknown = {}) => handlers.get(name)?.(event, ctx);
	const renderers = new Map<string, Parameters<ExtensionAPI["registerMessageRenderer"]>[1]>();
	let start!: (task: string) => Promise<void>;
	registerLoop({
		on: (name: string, fn: (event: unknown, context: unknown) => unknown) => {
			handlers.set(name, fn);
			return () => handlers.delete(name);
		},
		registerEntryRenderer() {},
		registerMessageRenderer: (type, renderer) => {
			// SAFETY: The test renders only /loop string messages; their details are unused.
			renderers.set(type, renderer as Parameters<ExtensionAPI["registerMessageRenderer"]>[1]);
		},
		registerCommand: (name, options) => {
			assert.equal(name, "loop");
			// SAFETY: The command uses only isIdle and ui from this test context.
			start = async (task) => {
				const context: Partial<Parameters<typeof options.handler>[1]> = {
					mode: "tui",
					isIdle: ctx.isIdle,
					ui: ctx.ui as Partial<Parameters<typeof options.handler>[1]["ui"]> as Parameters<
						typeof options.handler
					>[1]["ui"],
				};
				await options.handler(task, context as Parameters<typeof options.handler>[1]);
			};
		},
		sendMessage: (message: unknown, options: unknown) => {
			assert.deepEqual(options, { triggerTurn: true });
			emit("before_agent_start", { messageType: "custom", message });
		},
		appendEntry: (_id: string, summary: unknown) => summaries.push(summary),
		// SAFETY: This fake implements the host methods used by registerLoop; emit supplies fixture events.
	} as Partial<ExtensionAPI> as ExtensionAPI);
	const stop = () => (summaries[0] as { stop?: string } | undefined)?.stop;
	return {
		start,
		emit,
		stop,
		statuses,
		summaries,
		renderers,
		/** The model's final assistant reply for the current turn. */
		reply: (text: string) =>
			emit("message_end", {
				message: { role: "assistant", content: [{ type: "text", text }] },
			}),
		check: (output: string, exit = 1, command = "bun run test") =>
			emit("tool_result", {
				toolName: "bash",
				input: { command },
				isError: exit !== 0,
				structuredContent: { exit_code: exit },
				content: [{ type: "text", text: output }],
			}),
		boundary: (outcome = "completed", canContinue = true) =>
			emit("agent_before_settle", { outcome, context: { canContinue }, entries: [] }),
	};
}

test("/loop renders the task as one row, like a bash or agent row", async () => {
	const f = fixture();
	await f.start("Fix parser");
	for (const type of ["pix-loop-task", "pix-loop"]) {
		const render = f.renderers.get(type);
		// SAFETY: The renderer reads only content; fg and bold are the only theme methods used.
		type Args = Parameters<NonNullable<typeof render>>;
		const row = render?.(
			{ content: "Fix parser\nnow" } as Args[0],
			{ expanded: false, outputPad: 0 } as Args[1],
			{ fg: (_role: string, text: string) => text, bold: (text: string) => text } as Args[2],
		)?.render(40);
		assert.equal(row?.length, 1);
		assert.match(row?.[0] ?? "", /^\S+\s+loop Fix parser now/);
	}
});

test("/loop continues on every stop, even when the task has no test", async () => {
	const f = fixture();
	await f.start("Rename the flag");
	f.reply("Renamed the flag.");
	assert.match(JSON.stringify(f.boundary()), /no ::loop\[done\] yet/);
	f.reply("Checked every call site.\n\n::loop[done]");
	assert.equal(f.boundary(), undefined);
	f.emit("agent_settled");
	assert.equal(f.stop(), "The model reported the task done.");
	assert.deepEqual(f.statuses, [
		"running · end with ::loop[done] · max 2 continuations",
		"1/2 · no ::loop[done] yet · continuing",
		undefined,
	]);
	assert.deepEqual(f.summaries, [
		{ passes: 1, files: [], stop: "The model reported the task done.", ended: "done" },
	]);
});

test("/loop keeps going while the last check is red, even after ::loop[done]", async () => {
	const f = fixture();
	await f.start("Fix parser");
	f.emit("tool_result", { toolName: "edit", input: { path: "parser.ts" }, isError: false });
	f.check("1 fail");
	f.reply("Fixed.\n::loop[done]");
	assert.match(JSON.stringify(f.boundary()), /test failed \(exit 1\)/);
	f.check("ok", 0);
	f.reply("Green now.\n::loop[done]");
	assert.equal(f.boundary(), undefined);
	f.emit("agent_settled");
	assert.deepEqual(f.summaries, [
		{
			passes: 1,
			files: ["parser.ts"],
			check: { kind: "Test", exit: 0 },
			stop: "The model reported the task done.",
			ended: "done",
		},
	]);
});

test("/loop stops when the model reports a blocker", async () => {
	const f = fixture();
	await f.start("Deploy it");
	f.reply("I need the API key.\n::loop[blocked] missing API key");
	assert.equal(f.boundary(), undefined);
	f.emit("agent_settled");
	assert.equal(f.stop(), "The model reported a blocker: missing API key");
});

test("/loop records why it ended when Pi refuses the continuation", async () => {
	const f = fixture();
	await f.start("Fix parser");
	f.reply("Working.");
	assert.equal(f.boundary("completed", false), undefined);
	f.emit("agent_settled");
	assert.equal(f.stop(), "Pi did not allow a continuation.");
});

test("/loop caps continuations at two and yields to prompts, rejections, errors and cancel", async () => {
	const capped = fixture();
	await capped.start("Fix parser");
	for (const _ of [1, 2]) {
		capped.reply("Still working.");
		assert.ok(capped.boundary());
	}
	capped.reply("Still working.");
	assert.equal(capped.boundary(), undefined);
	capped.emit("agent_settled");
	assert.equal(capped.stop(), "Continuation limit reached.");
	assert.equal(capped.summaries[0] && (capped.summaries[0] as { passes: number }).passes, 2);
	assert.equal(capped.statuses.at(-1), undefined);

	for (const stop of ["prompt", "rejection", "provider", "cancel"] as const) {
		const f = fixture();
		await f.start("Fix parser");
		f.reply("Working.");
		if (stop === "provider") assert.equal(f.boundary("error"), undefined);
		else if (stop === "cancel") assert.ok(f.boundary());
		else {
			assert.ok(f.boundary());
			f.reply("Working again.");
			if (stop === "prompt") f.emit("ui_prompt_start");
			if (stop === "rejection") f.emit("turn_end", { toolResults: [{ isError: true }] });
			assert.equal(f.boundary(), undefined);
		}
		f.emit("agent_settled", { aborted: stop === "cancel" });
		assert.equal(f.summaries.length, 1);
		assert.equal(f.statuses.at(-1), undefined);
	}
});
