import { describe, expect, test } from "bun:test";
import registerPixSubagent from "../src/index.ts";

function exposures(hostTools: object[]) {
	const tools = new Map<string, { exposure?: string }>();
	const starts: ((event: unknown, ctx: unknown) => void)[] = [];
	registerPixSubagent({
		registerTool: (def: { name: string; exposure?: string }) => tools.set(def.name, def),
		registerMessageRenderer() {},
		registerEntryRenderer() {},
		registerCommand() {},
		getAllTools: () => hostTools,
		on: (name: string, handler: (typeof starts)[number]) => {
			if (name === "session_start") starts.push(handler);
		},
	} as never);
	for (const start of starts) start({}, { ui: { setWidget() {}, setStatus() {} } });
	return [tools.get("agent")?.exposure, tools.get("agent_control")?.exposure];
}

describe("host agent tools", () => {
	test("Paseo's create_agent hides ours", () => {
		const paseo = { name: "create_agent", namespace: { name: "paseo" } };
		expect(exposures([paseo])).toEqual(["hidden", "hidden"]);
	});

	test("ours stay without Paseo", () => {
		expect(exposures([{ name: "create_agent" }])).not.toContain("hidden");
		expect(exposures([])).not.toContain("hidden");
	});
});
