import { describe, expect, test } from "bun:test";
import { COLLAPSED_TOOL_GLYPH, padIcon } from "@xynogen/pix-pretty/render-row";
import { createAgentControlTool } from "../src/control.ts";
import { createAgentTool } from "../src/tools.ts";

// Markers are width-normalized (padIcon) so wide and narrow glyphs share a column.
const OK = padIcon(COLLAPSED_TOOL_GLYPH.success);
const WARN = padIcon(COLLAPSED_TOOL_GLYPH.warning);
const ERR = padIcon(COLLAPSED_TOOL_GLYPH.error);
const STOP = padIcon("⊘");

const theme = {
	fg: (_color: string, text: string) => text,
	bold: (text: string) => text,
};

const ctx = {
	modelRegistry: {
		getAvailable: () => [
			{ provider: "test", id: "one" },
			{ provider: "test", id: "two" },
			{ provider: "test", id: "three" },
			{ provider: "test", id: "four" },
			{ provider: "test", id: "five" },
		],
		getAll: () => [],
	},
	model: undefined,
};

async function execute(tool: unknown, params: Record<string, unknown>, context: unknown = {}) {
	return (tool as { execute: (...args: unknown[]) => Promise<unknown> }).execute(
		"call",
		params,
		new AbortController().signal,
		undefined,
		context,
	);
}

function render(tool: unknown, result: unknown, expanded = false): string {
	const component = (
		tool as {
			renderResult: (...args: unknown[]) => { render(width: number): readonly string[] };
		}
	).renderResult(result, { expanded, isPartial: false }, theme, {
		state: { collapsed: true },
		expanded,
		invalidate: () => {},
	});
	return component
		.render(160)
		.map((line) => line.trimEnd())
		.join("\n")
		.trimEnd();
}

const frameTheme = {
	fg: (color: string, text: string) => `<${color}>${text}</${color}>`,
	bold: (text: string) => text,
};

function renderFramed(
	tool: unknown,
	result: unknown,
	expanded: boolean,
	isPartial = false,
	isError = false,
): readonly string[] {
	return (
		tool as {
			renderResult: (...args: unknown[]) => { render(width: number): readonly string[] };
		}
	)
		.renderResult(result, { expanded, isPartial }, frameTheme, {
			state: { collapsed: true },
			expanded,
			isError,
			invalidate: () => {},
		})
		.render(40);
}

function expectFrame(lines: readonly string[], color: "success" | "error") {
	expect(lines.length).toBeGreaterThan(1);
	expect(lines.at(-1)).toBe(`<${color}>${"─".repeat(40)}</${color}>`);
}

function expectUnframed(lines: readonly string[]) {
	expect(lines.some((line) => line.trim().length > 0)).toBe(true);
	expect(lines).not.toContain(`${"─".repeat(40)}`);
}

function renderCall(
	tool: unknown,
	args: Record<string, unknown>,
	collapsed: boolean,
	expanded = false,
): string {
	const component = (
		tool as {
			renderCall: (...args: unknown[]) => { render(width: number): readonly string[] };
		}
	).renderCall(args, theme, {
		state: { collapsed },
		expanded,
		invalidate: () => {},
	});
	return component
		.render(160)
		.map((line) => line.trimEnd())
		.join("\n")
		.trimEnd();
}

describe("expanded subagent result framing", () => {
	test("frames completed agent_info result green but leaves collapsed summary unframed", async () => {
		const tool = createAgentControlTool({} as never, new Map(), () => {});
		const result = await execute(tool, { action: "info", kind: "models", limit: 5 }, ctx);
		expectFrame(renderFramed(tool, result, true), "success");
		expectUnframed(renderFramed(tool, result, false));
		expectUnframed(renderFramed(tool, result, true, true));
	});

	test("frames metadata-free expanded tool errors red", () => {
		const errorResult = { content: [{ type: "text", text: "spawn failed" }] };
		expectFrame(
			renderFramed(
				createAgentTool({} as never, {} as never, new Map(), () => {}),
				errorResult,
				true,
				false,
				true,
			),
			"error",
		);
		expectFrame(
			renderFramed(
				createAgentControlTool({} as never, new Map(), () => {}),
				errorResult,
				true,
				false,
				true,
			),
			"error",
		);
	});

	test("frames terminal agent success green and error red only when expanded", () => {
		const tool = createAgentTool({} as never, {} as never, new Map(), () => {});
		const details = {
			displayName: "Agent",
			description: "Check framing",
			subagentType: "general",
			toolUses: 0,
			context: "",
			durationMs: 10,
		};
		const result = (status: string) => ({
			content: [{ type: "text", text: "Exact output" }],
			details: { ...details, status },
		});

		expectFrame(renderFramed(tool, result("completed"), true), "success");
		expectFrame(renderFramed(tool, result("steered"), true), "success");
		expectFrame(renderFramed(tool, result("error"), true), "error");
		expectUnframed(renderFramed(tool, result("completed"), false));
		expectUnframed(renderFramed(tool, result("running"), true, true));
		expectUnframed(renderFramed(tool, result("background"), true));
		expectUnframed(renderFramed(tool, result("aborted"), true));
		expectFrame(renderFramed(tool, result("aborted"), true, false, true), "error");
	});

	test("frames terminal agent_result success and errors without framing waiting states", async () => {
		const resultFor = async (status: string) => {
			const record = {
				status,
				result: status === "completed" ? "done" : undefined,
				error: status === "error" ? "failed" : undefined,
				resultConsumed: false,
			};
			const tool = createAgentControlTool(
				{ getRecord: () => record } as never,
				new Map(),
				() => {},
			);
			return [tool, await execute(tool, { action: "result", agent_id: "abc123" })] as const;
		};

		let [tool, result] = await resultFor("completed");
		expectFrame(renderFramed(tool, result, true), "success");
		expectUnframed(renderFramed(tool, result, false));
		[tool, result] = await resultFor("error");
		expectFrame(renderFramed(tool, result, true), "error");
		[tool, result] = await resultFor("running");
		expectUnframed(renderFramed(tool, result, true));
		[tool, result] = await resultFor("aborted");
		expectUnframed(renderFramed(tool, result, true));
		expectFrame(renderFramed(tool, result, true, false, true), "error");

		tool = createAgentControlTool({ getRecord: () => undefined } as never, new Map(), () => {});
		result = await execute(tool, { action: "result", agent_id: "missing" });
		expectFrame(renderFramed(tool, result, true), "error");
	});

	test("frames delivered agent_steer green and failures red without framing queued warnings", async () => {
		let tool = createAgentControlTool(
			{
				getRecord: () => ({ status: "running", session: { steer: async () => {} } }),
			} as never,
			new Map(),
			() => {},
		);
		let result = await execute(tool, {
			agent_id: "abc123",
			action: "steer",
			message: "focus",
		});
		expectFrame(renderFramed(tool, result, true), "success");
		expectUnframed(renderFramed(tool, result, false));

		tool = createAgentControlTool({ getRecord: () => undefined } as never, new Map(), () => {});
		result = await execute(tool, { agent_id: "missing", action: "steer", message: "focus" });
		expectFrame(renderFramed(tool, result, true), "error");

		tool = createAgentControlTool(
			{ getRecord: () => ({ status: "queued" }) } as never,
			new Map(),
			() => {},
		);
		result = await execute(tool, { agent_id: "abc123", action: "steer", message: "focus" });
		expectUnframed(renderFramed(tool, result, true));

		tool = createAgentControlTool(
			{
				getRecord: () => ({
					status: "running",
					result: "partial",
					session: { steer: async () => {} },
				}),
				abort: () => true,
				requestStop: () => "steered" as const,
			} as never,
			new Map(),
			() => {},
		);
		result = await execute(tool, { agent_id: "abc123", action: "stop" });
		expectUnframed(renderFramed(tool, result, true));
		expectFrame(renderFramed(tool, result, true, false, true), "error");
	});
});

describe("subagent utility compact renderers", () => {
	test("use the self-rendered shell so compact status marks have no box padding", () => {
		const tool = createAgentControlTool({} as never, new Map(), () => {});
		expect(tool.renderShell).toBe("self");
	});

	test("hide the separate call heading after collapse and restore it on expansion", () => {
		const tool = createAgentControlTool({} as never, new Map(), () => {});
		for (const args of [
			{ action: "info", kind: "types" },
			{ action: "result", agent_id: "abc123" },
			{ action: "steer", agent_id: "abc123" },
		]) {
			expect(renderCall(tool, args, true)).toBe("");
			expect(renderCall(tool, args, true, true)).not.toBe("");
		}
	});

	test("agent_control summarizes info and expands pretty content", async () => {
		const tool = createAgentControlTool({} as never, new Map(), () => {});
		const result = await execute(tool, { action: "info", kind: "models", limit: 5 }, ctx);
		expect(render(tool, result)).toContain(`${OK} agent_control info models · 5 available`);
		// Expanded view reformats the raw text into a colored, structured panel:
		// a `● Models · N` heading, every model id, and the guidance line survive.
		const text = (result as { content: { text: string }[] }).content[0]?.text ?? "";
		const expanded = render(tool, result, true);
		expect(expanded).toContain("Models · 5");
		expect(expanded).toContain("parent:");
		for (const id of text.match(/test\/\w+/g) ?? []) expect(expanded).toContain(id);
		expect(expanded).toContain("omit model to inherit the parent");
	});

	test("agent_control info indents under the tool name and hangs wrapped rows", () => {
		const tool = createAgentControlTool({} as never, new Map(), () => {});
		const meta = "⚡89 · 1M ctx · $4/$20 · frontier";
		const result = {
			content: [
				{
					type: "text",
					text: `Current parent: test/one  — ${meta}\n\nAvailable models:\ntest/one  — ${meta}\n\nOmit model.`,
				},
			],
			details: { _type: "agent-info", kind: "models", count: 1, guidance: "Omit model." },
		};
		const rows = (
			tool as unknown as {
				renderResult: (...args: unknown[]) => { render(width: number): readonly string[] };
			}
		)
			.renderResult(result, { expanded: true, isPartial: false }, theme, {
				state: {},
				expanded: true,
				invalidate: () => {},
			})
			.render(36)
			.filter((row) => row.trim() && !row.startsWith("─"));
		// Heading/guidance at the body column (3), list rows at 5, their wraps hang at 7.
		const shape = rows.map((row) => `${row.length - row.trimStart().length}:${row.trim()}`);
		expect(shape[0]).toBe("3:● Models · 1");
		expect(shape.at(-1)).toBe("3:Omit model.");
		expect(shape.slice(1, -1).join("\n")).toMatch(
			/^5:parent: test\/one — .+\n7:.+\n5:test\/one — .+\n7:.+$/,
		);
	});

	test("agent_control info active expands to one structured row per agent", async () => {
		const manager = {
			listAgents: () => [
				{
					id: "agent-abc",
					status: "completed",
					type: "Explore",
					description: "scout auth flow",
					invocation: { modelName: "opus 4.8" },
				},
				{
					id: "agent-def",
					status: "running",
					type: "Plan",
					description: "design refactor",
					invocation: { modelName: "sonnet" },
				},
			],
		};
		const tool = createAgentControlTool(manager as never, new Map(), () => {});
		const result = await execute(tool, { action: "info", kind: "active" }, ctx);
		const structured = result as {
			content: { type: string; text: string }[];
			details: { rows: { id: string; status: string; modelName?: string }[] };
		};
		expect(structured.details.rows).toEqual([
			expect.objectContaining({ id: "agent-def", status: "running", modelName: "sonnet" }),
			expect.objectContaining({ id: "agent-abc", status: "completed", modelName: "opus 4.8" }),
		]);
		structured.content = [{ type: "text", text: "The display text changed." }];
		const expanded = render(tool, result, true);
		expect(expanded).toContain("Agents · 2");
		// Each row: <mark> <id> <type> [model] · <desc>
		expect(expanded).toContain(`${OK} agent-abc Explore [opus 4.8] · scout auth flow`);
		expect(expanded).toContain("agent-def Plan [sonnet] · design refactor");
		expect(expanded).toContain("Pass an ID to agent_control");
	});

	test("agent_control routes result, steer, and stop through one public tool", async () => {
		const record = {
			status: "running",
			result: "partial",
			resultConsumed: false,
			session: { steer: async () => {} },
		};
		const manager = {
			getRecord: () => record,
			abort: () => true,
			requestStop: () => "steered" as const,
		};
		const tool = createAgentControlTool(manager as never, new Map(), () => {});

		let result = await execute(tool, { action: "result", agent_id: "abc123" });
		expect(render(tool, result)).toContain(`${WARN} agent_control result abc123 · still running`);
		result = await execute(tool, {
			action: "steer",
			agent_id: "abc123",
			message: "focus",
		});
		expect(render(tool, result)).toContain(`${OK} agent_control steer abc123 · delivered`);
		// Default stop is graceful: steer a summarize request, keep the agent alive.
		result = await execute(tool, { action: "stop", agent_id: "abc123" });
		expect(render(tool, result)).toContain(
			`${STOP} agent_control stop abc123 · summarizing progress`,
		);
		// force: true hard-kills and surfaces whatever partial output survived.
		result = await execute(tool, { action: "stop", agent_id: "abc123", force: true });
		expect(render(tool, result)).toContain(
			`${STOP} agent_control stop abc123 · partial output saved`,
		);
	});

	test("agent_result covers completed, running, queued, error, and not-found", async () => {
		for (const [status, marker, label] of [
			["completed", OK, "completed"],
			["steered", OK, "steered"],
			["running", WARN, "still running"],
			["queued", WARN, "queued"],
			["aborted", WARN, "aborted"],
			["stopped", STOP, "stopped"],
			["error", ERR, "error"],
		] as const) {
			const record = {
				id: "abc123",
				status,
				result: status === "completed" ? "Exact final output" : undefined,
				error: status === "error" ? "provider failed" : undefined,
				resultConsumed: false,
			};
			const manager = { getRecord: () => record };
			const activity = new Map([["abc123", { responseText: "Partial output" }]]);
			const tool = createAgentControlTool(manager as never, activity as never, () => {});
			const result = await execute(tool, { action: "result", agent_id: "abc123", verbose: false });
			const output = render(tool, result);
			expect(output).toContain(`${marker} agent_control result abc123 · ${label}`);
			const exact = (result as { content: { text: string }[] }).content[0]?.text ?? "";
			expect(render(tool, result, true)).toContain(exact);
			expect(record.resultConsumed).toBe(true);
		}

		const tool = createAgentControlTool(
			{ getRecord: () => undefined } as never,
			new Map(),
			() => {},
		);
		const result = await execute(tool, { action: "result", agent_id: "missing", verbose: false });
		expect(render(tool, result)).toContain(`${ERR} agent_control result missing · not found`);
	});

	test("agent_result preserves verbose conversation semantics", async () => {
		const record = {
			status: "completed",
			result: "latest",
			resultConsumed: false,
			session: {
				messages: [{ role: "assistant", content: [{ type: "text", text: "Full chat" }] }],
			},
		};
		const tool = createAgentControlTool({ getRecord: () => record } as never, new Map(), () => {});
		const result = await execute(tool, { action: "result", agent_id: "abc123", verbose: true });
		expect((result as { details: { verbose: boolean } }).details.verbose).toBe(true);
		expect(render(tool, result, true)).toContain(
			(result as { content: { text: string }[] }).content[0]?.text ?? "",
		);
	});

	test("agent steer and stop outcomes are metadata-driven", async () => {
		const steerRecord = { status: "running", session: { steer: async () => {} } };
		let tool = createAgentControlTool(
			{ getRecord: () => steerRecord } as never,
			new Map(),
			() => {},
		);
		let result = await execute(tool, { agent_id: "abc123", action: "steer", message: "focus" });
		expect(render(tool, result)).toContain(`${OK} agent_control steer abc123 · delivered`);

		const queuedRecord: { status: string; pendingSteers?: string[] } = { status: "queued" };
		tool = createAgentControlTool({ getRecord: () => queuedRecord } as never, new Map(), () => {});
		result = await execute(tool, { agent_id: "abc123", action: "steer", message: "focus" });
		expect(render(tool, result)).toContain(`${WARN} agent_control steer abc123 · queued`);

		const stoppedRecord = { status: "running", result: "partial" };
		tool = createAgentControlTool(
			{
				getRecord: () => stoppedRecord,
				abort: () => true,
				requestStop: () => "steered" as const,
			} as never,
			new Map(),
			() => {},
		);
		result = await execute(tool, { agent_id: "abc123", action: "stop" });
		expect(render(tool, result)).toContain(
			`${STOP} agent_control stop abc123 · summarizing progress`,
		);
		expect(render(tool, result, true)).toContain("Stop requested for agent");

		// force:true hard-kills and keeps the old partial-output path.
		tool = createAgentControlTool(
			{
				getRecord: () => stoppedRecord,
				abort: () => true,
				requestStop: () => "steered" as const,
			} as never,
			new Map(),
			() => {},
		);
		result = await execute(tool, { agent_id: "abc123", action: "stop", force: true });
		expect(render(tool, result)).toContain(
			`${STOP} agent_control stop abc123 · partial output saved`,
		);
	});

	test("agent steer covers not-found, invalid, already-finished, and execution errors", async () => {
		let tool = createAgentControlTool({ getRecord: () => undefined } as never, new Map(), () => {});
		let result = await execute(tool, { agent_id: "missing", action: "steer", message: "focus" });
		expect(render(tool, result)).toContain(`${ERR} agent_control steer missing · not found`);

		tool = createAgentControlTool(
			{ getRecord: () => ({ status: "running" }) } as never,
			new Map(),
			() => {},
		);
		result = await execute(tool, { agent_id: "abc123", action: "steer" });
		expect(render(tool, result)).toContain(`${ERR} agent_control steer abc123 · invalid`);

		tool = createAgentControlTool(
			{
				getRecord: () => ({ status: "completed", result: "done" }),
				abort: () => false,
				requestStop: () => "not-running" as const,
			} as never,
			new Map(),
			() => {},
		);
		result = await execute(tool, { agent_id: "abc123", action: "stop" });
		expect(render(tool, result)).toContain(`${WARN} agent_control stop abc123 · already finished`);

		tool = createAgentControlTool(
			{
				getRecord: () => ({
					status: "running",
					session: { steer: async () => Promise.reject(new Error("transport failed")) },
				}),
			} as never,
			new Map(),
			() => {},
		);
		result = await execute(tool, { agent_id: "abc123", action: "steer", message: "focus" });
		expect(render(tool, result)).toContain(`${ERR} agent_control steer abc123 · error`);
	});
});
