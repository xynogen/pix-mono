import { expect, test } from "bun:test";
import {
	BUILTIN_TOOL_NAMES,
	getAgentConfig,
	getAvailableTypes,
	getToolNamesForType,
	registerAgents,
} from "../src/agent-types.ts";
import { DEFAULT_AGENTS } from "../src/default-agents.ts";
import { resolveAgentInvocationConfig } from "../src/invocation-config.ts";

test("BUILTIN_TOOL_NAMES is the 7 pi built-ins", () => {
	expect(new Set(BUILTIN_TOOL_NAMES)).toEqual(
		new Set(["read", "bash", "edit", "write", "grep", "find", "ls"]),
	);
});

test("defaults register and Explore is read-only", () => {
	registerAgents(new Map());
	expect(getAvailableTypes()).toEqual(expect.arrayContaining(["general", "Explore", "Plan"]));
	// Explore omits write/edit/bash
	const explore = getToolNamesForType("Explore");
	expect(explore).not.toContain("write");
	expect(explore).not.toContain("edit");
});

test("getToolNamesForType falls back to all built-ins for unknown type", () => {
	registerAgents(new Map());
	expect(new Set(getToolNamesForType("does-not-exist"))).toEqual(new Set(BUILTIN_TOOL_NAMES));
});

test("no default agent carries a baked-in model", () => {
	// Type must imply tools + persona only — never a model. Caller picks model.
	for (const [_name, config] of DEFAULT_AGENTS) {
		expect(config.model).toBeUndefined();
	}
	// Sanity: built-ins are general, Explore, Plan, Mentor
	expect([...DEFAULT_AGENTS.keys()].sort()).toEqual(["Explore", "Mentor", "Plan", "general"]);
});

test("defaults resolve with no model — caller inherits parent", () => {
	registerAgents(new Map());
	for (const name of getAvailableTypes()) {
		const cfg = getAgentConfig(name);
		expect(cfg).toBeDefined();
		const r = resolveAgentInvocationConfig(cfg, {});
		expect(r.modelInput).toBeUndefined();
		expect(r.modelFromParams).toBe(false);
	}
});
