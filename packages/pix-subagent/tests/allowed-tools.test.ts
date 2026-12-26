import { expect, test } from "bun:test";
import { narrowTools } from "../src/agent-runner.ts";
import { createAgentTool } from "../src/tools.ts";

test("omitting allowlist keeps the full resolved set", () => {
	expect(narrowTools(["read", "bash", "edit"])).toEqual(["read", "bash", "edit"]);
});

test("allowlist intersects — never widens", () => {
	expect(narrowTools(["read", "bash", "edit"], ["read", "write"])).toEqual(["read"]);
});

test("empty allowlist yields no tools", () => {
	expect(narrowTools(["read", "bash"], [])).toEqual([]);
});

/** Run the `agent` tool against a fake manager and capture what it would spawn. */
async function launch(allowed_tools?: string[]) {
	const spawned: { allowedToolNames?: string[] }[] = [];
	const manager = {
		spawn: (...args: unknown[]) => {
			spawned.push(args[4] as { allowedToolNames?: string[] });
			return "agent-x";
		},
		getRecord: () => undefined,
	};
	const pi = { getAllTools: () => [{ name: "web" }] };
	const tool = createAgentTool(pi as never, manager as never, new Map(), () => {});
	const result = await tool.execute(
		"call",
		{ prompt: "p", description: "d", type: "general", allowed_tools },
		undefined,
		undefined,
		{} as never,
	);
	const text = result.content[0]?.type === "text" ? result.content[0].text : "";
	const tags = (result.details as { tags?: string[] } | undefined)?.tags ?? [];
	return { spawned, text, tags };
}

test("omitted allowed_tools spawns without a restriction", async () => {
	const { spawned } = await launch();
	expect(spawned).toHaveLength(1);
	expect(spawned[0]?.allowedToolNames).toBeUndefined();
});

test("empty allowed_tools spawns with no tools", async () => {
	const { spawned } = await launch([]);
	expect(spawned[0]?.allowedToolNames).toEqual([]);
});

test("allowed_tools keeps extension tool names", async () => {
	const { spawned, tags } = await launch(["read", "web"]);
	expect(spawned[0]?.allowedToolNames).toEqual(["read", "web"]);
	expect(tags.join()).not.toContain("unknown tool names");
});

test("partly unknown allowed_tools passes through and tags the unknown names", async () => {
	const { spawned, tags } = await launch(["read", "nope"]);
	expect(spawned[0]?.allowedToolNames).toEqual(["read", "nope"]);
	expect(tags).toContain("(unknown tool names ignored: nope)");
});

test("entirely unknown allowed_tools does not spawn", async () => {
	const { spawned, text } = await launch(["nope", "nada"]);
	expect(spawned).toHaveLength(0);
	expect(text).toContain("nope, nada");
});
