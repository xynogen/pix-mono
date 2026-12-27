import { afterAll, beforeAll, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tempDir } from "@xynogen/pix-runtime/paths";

let agentDir: string;
let mode: typeof import("../src/mode.ts");

beforeAll(async () => {
	agentDir = mkdtempSync(join(tempDir(), "optimizer-mode-test-"));
	// The runtime singleton binds its agent dir on first use; set it first.
	process.env.PI_CODING_AGENT_DIR = agentDir;
	mode = await import("../src/mode.ts");
	const { pixRuntime } = await import("@xynogen/pix-runtime/config");
	await pixRuntime().init();
});

afterAll(() => {
	delete process.env.PI_CODING_AGENT_DIR;
	rmSync(agentDir, { recursive: true, force: true });
});

test("resolveLevel accepts names, numbers and stop words only", () => {
	const resolve = (arg: string) =>
		mode.resolveLevel(arg, ["off", "lite", "full"], { "1": "lite" }, new Set(["stop"]));
	expect([" FULL ", "1", "stop", "huge"].map(resolve)).toEqual(["full", "lite", "off", null]);
});

test("a level change injects the prompt, persists and survives a new session", async () => {
	type Handler = (event: unknown, ctx: unknown) => Promise<{ systemPrompt: string } | undefined>;
	const ctx = { ui: { notify() {} }, sessionManager: { getEntries: () => [] } };
	const start = () => {
		const handlers = new Map<string, Handler>();
		const handle = mode.createMode<"off" | "lite">(
			{ on: (name: string, h: Handler) => handlers.set(name, h), appendEntry() {} } as never,
			{ set() {} } as never,
			{
				name: "ste",
				help: "",
				levels: ["off", "lite"],
				buildPrompt: (level) => (level === "off" ? "" : "RULES"),
				resolve: (value) => (value === "lite" || value === "off" ? value : null),
				notify: (level) => level,
			},
		);
		const inject = () => handlers.get("before_agent_start")!({ systemPrompt: "BASE" }, ctx);
		return { handle, handlers, inject };
	};

	const first = start();
	expect(await first.inject()).toBeUndefined();
	await first.handle.run("nonsense", ctx as never);
	expect(first.handle.current()).toBe("off");
	await first.handle.run("lite", ctx as never);
	expect((await first.inject())?.systemPrompt).toBe("RULES\n\nBASE");

	const next = start();
	await next.handlers.get("session_start")!({}, ctx);
	expect(next.handle.current()).toBe("lite");
});
