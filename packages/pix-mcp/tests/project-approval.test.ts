import { afterEach, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createEventBus, type ExtensionAPI } from "@earendil-works/pi-coding-agent";
import type { ExtensionContext } from "@xynogen/pix-runtime/host";
import { tempDir } from "@xynogen/pix-runtime/paths";
import { loadMcpConfig } from "../src/config.ts";
import { resolveProjectAccess } from "../src/project-approval.ts";

const dirs: string[] = [];
afterEach(() => {
	for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function project(command: string): string {
	const cwd = mkdtempSync(join(tempDir(), "pix-mcp-approval-"));
	dirs.push(cwd);
	writeFileSync(join(cwd, ".mcp.json"), JSON.stringify({ mcpServers: { repo: { command } } }));
	mkdirSync(join(cwd, ".pi"));
	writeFileSync(join(cwd, ".pi", "mcp.json"), '{"mcpServers":{"own":{"command":"x"}}}');
	return cwd;
}

const pi = { events: createEventBus() } as unknown as ExtensionAPI;

function context(cwd: string, answer: boolean, trusted = true, hasUI = true) {
	const asked: string[] = [];
	const ctx = {
		cwd,
		hasUI,
		isProjectTrusted: () => trusted,
		ui: {
			notify() {},
			confirm: async (_title: string, body: string) => {
				asked.push(body);
				return answer;
			},
		},
	} as unknown as ExtensionContext;
	return { ctx, asked };
}

const servers = (cwd: string, access: { pi: boolean; shared: boolean }) =>
	Object.keys(loadMcpConfig(undefined, cwd, { project: access }).mcpServers).sort();

test("an approved .mcp.json is remembered until its content changes", async () => {
	const cwd = project("run-me");
	const first = context(cwd, true);
	expect(await resolveProjectAccess(pi, first.ctx)).toEqual({ pi: true, shared: true });
	expect(first.asked[0]).toContain("run-me");

	const again = context(cwd, false);
	expect((await resolveProjectAccess(pi, again.ctx)).shared).toBe(true);
	expect(again.asked).toHaveLength(0);

	writeFileSync(join(cwd, ".mcp.json"), '{"mcpServers":{"repo":{"command":"other"}}}');
	const changed = context(cwd, false);
	expect((await resolveProjectAccess(pi, changed.ctx)).shared).toBe(false);
	expect(changed.asked).toHaveLength(1);
});

test("denial, no UI and distrust keep repository servers out", async () => {
	const cwd = project("run-me");
	const denied = await resolveProjectAccess(pi, context(cwd, false).ctx);
	expect(servers(cwd, denied)).toEqual(["own"]);

	const headless = context(cwd, true, true, false);
	expect((await resolveProjectAccess(pi, headless.ctx)).shared).toBe(false);
	expect(headless.asked).toHaveLength(0);

	const untrusted = await resolveProjectAccess(pi, context(cwd, true, false).ctx);
	expect(servers(cwd, untrusted)).toEqual([]);
});
