/**
 * tools.test.ts — characterisation of the `agent` tool's launch paths and call header.
 */

import { describe, expect, test } from "bun:test";
import { renderTitle } from "@xynogen/pix-pretty/render-row";
import { registerAgents } from "../src/agent-types.ts";
import { createAgentTool, formatAgentCall } from "../src/tools.ts";

registerAgents(new Map());

type Obj = Record<string, unknown>;
interface Result {
	content: { text?: string }[];
	details?: Obj;
}

const model = { provider: "p", id: "parent-20250101" };

function harness(record: Obj | undefined) {
	const spawned: Obj[] = [];
	const activity = new Map();
	const manager = {
		spawn: (...args: unknown[]) => {
			spawned.push(args[4] as Obj);
			return "agent-x";
		},
		getRecord: () => record,
	};
	const tool = createAgentTool({} as never, manager as never, activity, () => {});
	const run = (params: Obj, onUpdate?: (r: Result) => void) =>
		tool.execute(
			"call",
			{ prompt: "p", description: "d", type: "general", ...params } as never,
			undefined,
			onUpdate as never,
			{ model, modelRegistry: {} } as never,
		) as Promise<Result>;
	return { spawned, activity, run, tool };
}

describe("agent execute", () => {
	test("rejects a non-boolean remind", async () => {
		const { run, spawned } = harness(undefined);
		expect((await run({ remind: "yes" })).content[0]?.text).toBe("remind must be a boolean.");
		expect(spawned).toHaveLength(0);
	});

	test("background launch: spawn options, tags and launch text", async () => {
		const { run, spawned, activity } = harness(undefined);
		const result = await run({ type: "bogus", thinking: "high", turns: 3, remind: true });

		expect(spawned[0]).toMatchObject({
			description: "d",
			model,
			maxTurns: 3,
			thinkingLevel: "high",
			isBackground: true,
			invocation: { modelName: "parent", thinking: "high", maxTurns: 3, remind: true },
		});
		expect(spawned[0]).not.toHaveProperty("signal");
		expect(activity.has("agent-x")).toBe(true);
		expect(result.content[0]?.text).toStartWith("Launched agent-x.");
		expect(result.content[0]?.text).toContain("remind:on");
		expect(result.details).toMatchObject({
			status: "background",
			agentId: "agent-x",
			modelName: "parent",
			subagentType: "general",
			tags: ["(unknown type → general)", "thinking: high", "remind:on"],
		});
	});

	test("foreground run: initial partial, inline result, record consumed", async () => {
		const record: Obj = {
			id: "agent-x",
			status: "completed",
			result: " ok ",
			toolUses: 2,
			startedAt: 0,
			completedAt: 5,
			lifetimeUsage: { input: 0, output: 7, cacheWrite: 0 },
		};
		const { run, spawned, activity } = harness(record);
		const updates: Result[] = [];
		const result = await run({ background: false, remind: true }, (r) => updates.push(r));

		expect(spawned[0]).toMatchObject({ isBackground: false });
		expect(spawned[0]?.invocation).toMatchObject({ remind: false });
		expect(updates[0]?.details).toMatchObject({ status: "running", activity: "starting…" });
		expect(result.content[0]?.text).toBe("ok");
		expect(result.details).toMatchObject({ status: "completed", toolUses: 2, outputTokens: 7 });
		expect(record.resultConsumed).toBe(true);
		expect(activity.size).toBe(0);
	});
});

test("call header is the formatter output with the shared title", () => {
	const theme = {
		fg: (color: string, s: string) => `<${color}>${s}</>`,
		bold: (s: string) => `*${s}*`,
	};
	const { tool } = harness(undefined);
	const args = { type: "general", description: "agent work", model: "m" };
	const renderCtx = { state: {}, expanded: false, invalidate() {} };
	const card = tool.renderCall?.(args as never, theme as never, renderCtx as never);
	const expected = formatAgentCall(args, theme as never, false).replace(
		theme.fg("toolTitle", theme.bold("agent")),
		renderTitle(theme as never, "agent", renderCtx as never),
	);
	expect(card?.render(500).map((line) => line.trimEnd())).toEqual([expected]);
});
