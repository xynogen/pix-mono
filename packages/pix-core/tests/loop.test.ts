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
		renderers,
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
	f.emit("tool_result", { toolName: "edit", input: { path: "parser.ts" }, isError: false });
	for (const [index, output] of ["first", "second"].entries()) {
		f.check(output);
		assert.match(JSON.stringify(f.boundary()), new RegExp(`Loop ${index + 1}/2.*failed`));
	}
	f.check("third");
	assert.equal(f.boundary(), undefined);
	f.emit("agent_settled");
	assert.deepEqual(f.statuses, [
		"running · up to 2 continuations if a test/build fails",
		"1/2 · test failed · continuing",
		"2/2 · test failed · continuing",
		undefined,
	]);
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
