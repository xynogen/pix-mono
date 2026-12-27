import { describe, expect, test } from "bun:test";
import { registerAgents } from "../src/agent-types.ts";
import { createAgentControlTool } from "../src/control.ts";
import { createAgentTool } from "../src/tools.ts";

interface Result {
	content: { type: string; text?: string }[];
	details?: { status?: string; outcome?: string };
	isError?: boolean;
}

const registry = { getAll: () => [], getAvailable: () => [] };
registerAgents(new Map()); // built-in types, so "Mentor" resolves

async function execute(tool: unknown, params: object, context: object = {}): Promise<Result> {
	return (tool as { execute: (...args: unknown[]) => Promise<Result> }).execute(
		"call",
		params,
		undefined,
		undefined,
		{ modelRegistry: registry, ...context },
	);
}

function control(manager: object, params: object) {
	return execute(
		createAgentControlTool(manager as never, new Map(), () => {}),
		params,
	);
}

function agent(manager: object, params: object, context?: object) {
	const pi = { getAllTools: () => [] };
	const tool = createAgentTool(pi as never, manager as never, new Map(), () => {});
	return execute(tool, { prompt: "p", description: "d", type: "general", ...params }, context);
}

const record = (status: string, extra: object = {}) => ({
	id: "a1",
	status,
	toolUses: 0,
	startedAt: 0,
	completedAt: 1,
	lifetimeUsage: { input: 0, output: 0, cacheWrite: 0 },
	...extra,
});

const throwing = {
	spawn: () => {
		throw new Error("no slot");
	},
};

const finishing = (status: string) => ({
	spawn: () => "a1",
	getRecord: () => record(status, status === "error" ? { error: "boom" } : { result: "ok" }),
});

const resuming = (outcome: unknown) => ({
	getRecord: () => record("completed", { session: {} }),
	resume: async () => outcome,
});

const brokenSession = {
	steer: async () => {
		throw new Error("closed");
	},
};

describe("failures are marked isError", () => {
	const missing = { getRecord: () => undefined };
	const running = { getRecord: () => record("running") };
	const cases: [string, () => Promise<Result>, string][] = [
		["result: not found", () => control(missing, { action: "result", agent_id: "x" }), "not found"],
		["steer: not found", () => control(missing, { action: "steer", agent_id: "x" }), "not found"],
		["stop: not found", () => control(missing, { action: "stop", agent_id: "x" }), "not found"],
		["control: no agent_id", () => control({}, { action: "stop" }), "Missing required"],
		["steer: no message", () => control(running, { action: "steer", agent_id: "a1" }), "Missing"],
		[
			"steer: session throws",
			() =>
				control(
					{ getRecord: () => record("running", { session: brokenSession }) },
					{ action: "steer", agent_id: "a1", message: "m" },
				),
			"Failed to steer",
		],
		["agent: unknown model", () => agent({}, { model: "no-such-model" }), "no-such-model"],
		[
			"agent: rejected Mentor model",
			() => agent({}, { type: "Mentor" }, { model: { provider: "t", id: "zzqx-unscored" } }),
			"Mentor",
		],
		["agent: all tools unknown", () => agent({}, { allowed_tools: ["nope"] }), "nope"],
		["agent: background spawn fails", () => agent(throwing, {}), "no slot"],
		["agent: foreground spawn fails", () => agent(throwing, { background: false }), "no slot"],
		[
			"agent: foreground run errors",
			() => agent(finishing("error"), { background: false }),
			"boom",
		],
		["resume: not found", () => agent(missing, { resume: "x" }), "not found"],
		["resume: no session", () => agent(running, { resume: "a1" }), "no active session"],
		["resume: fails", () => agent(resuming(undefined), { resume: "a1" }), "Failed to resume"],
		[
			"resume: run errors",
			() => agent(resuming(record("error", { error: "boom" })), { resume: "a1" }),
			"boom",
		],
	];

	test.each(cases)("%s", async (_name, run, text) => {
		const result = await run();
		expect(result.content[0]?.text).toContain(text);
		expect(result.isError).toBe(true);
	});

	test("errored foreground run keeps its details", async () => {
		const result = await agent(finishing("error"), { background: false });
		expect(result.details?.status).toBe("error");
	});
});

describe("non-failures stay unmarked", () => {
	const cases: [string, () => Promise<Result>][] = [
		["foreground completed", () => agent(finishing("completed"), { background: false })],
		["resume busy", () => agent(resuming("busy"), { resume: "a1" })],
		[
			"stop already finished",
			() =>
				control(
					{ getRecord: () => record("completed"), requestStop: () => "not-running" },
					{ action: "stop", agent_id: "a1" },
				),
		],
		[
			"stopped while queued",
			() =>
				control(
					{ getRecord: () => record("queued"), requestStop: () => "stopped" },
					{ action: "stop", agent_id: "a1" },
				),
		],
		["empty list", () => control({ listAgents: () => [] }, { action: "info" })],
	];

	test.each(cases)("%s", async (_name, run) => {
		expect((await run()).isError).toBeUndefined();
	});
});
