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
		ui: { setStatus: (_id: string, status?: string) => statuses.push(status) },
	};
	const emit = (name: string, event: unknown = {}) => handlers.get(name)?.(event, ctx);
	let start!: (task: string) => Promise<void>;
	registerLoop({
		on: (name: string, fn: (event: unknown, context: unknown) => unknown) => {
			handlers.set(name, fn);
			return () => handlers.delete(name);
		},
		registerEntryRenderer() {},
		registerCommand: (name, options) => {
			assert.equal(name, "loop");
			// SAFETY: The command uses only isIdle and ui from this test context.
			start = async (task) => {
				const context: Partial<Parameters<typeof options.handler>[1]> = {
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
	return {
		start,
		emit,
		statuses,
		summaries,
		check: (output: string, exit = 1, command = "bun run test") =>
			emit("tool_result", {
				toolName: "bash",
				input: { command },
				isError: exit !== 0,
				structuredContent: { exit_code: exit },
				content: [{ type: "text", text: output }],
			}),
		boundary: (outcome = "completed") =>
			emit("agent_before_settle", { outcome, context: { canContinue: true }, entries: [] }),
	};
}

test("/loop is opt-in, caps continuations and records the changes and last check", async () => {
	const f = fixture();
	f.check("first");
	assert.equal(f.boundary(), undefined);
	await f.start("Fix parser");
	f.emit("tool_result", { toolName: "edit", input: { path: "parser.ts" }, isError: false });
	for (const [index, output] of ["first", "second"].entries()) {
		f.check(output);
		assert.match(JSON.stringify(f.boundary()), new RegExp(`Loop ${index + 1}/2.*failed`));
	}
	f.check("third");
	assert.equal(f.boundary(), undefined);
	f.emit("agent_settled");
	assert.deepEqual(f.statuses, ["Loop 0/2", "Loop 1/2", "Loop 2/2", undefined]);
	assert.deepEqual(f.summaries, [
		{
			passes: 2,
			files: ["parser.ts"],
			check: { kind: "Test", exit: 1 },
			stop: "Continuation limit reached.",
		},
	]);
	assert.equal(f.boundary(), undefined);
});

test("/loop stops on a pass, repeat, stale result, prompt, rejection, provider failure, or cancellation", async () => {
	for (const stop of [
		"pass",
		"repeat",
		"stale",
		"prompt",
		"rejection",
		"provider",
		"cancel",
	] as const) {
		const f = fixture();
		await f.start("Fix parser");
		f.check("unrelated", 1, "git diff");
		assert.equal(f.boundary(), undefined);
		f.check("failure");
		if (stop === "provider") assert.equal(f.boundary("error"), undefined);
		else if (stop !== "cancel") {
			assert.ok(f.boundary());
			if (stop === "pass") f.check("success", 0);
			if (stop === "repeat") f.check("failure");
			if (stop === "prompt") {
				f.check("different failure");
				f.emit("ui_prompt_start");
			}
			if (stop === "rejection") {
				f.check("different failure");
				f.emit("turn_end", { toolResults: [{ isError: true }] });
			}
			assert.equal(f.boundary(), undefined);
		}
		f.emit("agent_settled", { aborted: stop === "cancel" });
		assert.equal(f.summaries.length, 1);
		assert.equal(f.statuses.at(-1), undefined);
	}
});
