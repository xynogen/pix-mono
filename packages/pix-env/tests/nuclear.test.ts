import { expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createEventBus, type ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { setUnattendedMode } from "@xynogen/pix-runtime";
import { tempDir } from "@xynogen/pix-runtime/paths";
import register from "../src/extension.ts";

const braced = (k: string) => `${String.fromCharCode(36, 123)}${k}}`;

test("nuclear skips env write, read, and injection approval while retaining validation", async () => {
	const cwd = mkdtempSync(join(tempDir(), "pix-env-nuclear-"));
	const previousCwd = process.cwd();
	const events = createEventBus();
	let tool: any;
	let inject: any;
	register({
		events,
		registerTool(t: any) {
			tool = t;
		},
		on(name: string, fn: any) {
			if (name === "tool_call") inject = fn;
		},
	} as unknown as ExtensionAPI);
	setUnattendedMode(events, "nuclear");
	const ctx = { cwd, hasUI: false };
	try {
		process.chdir(cwd);
		writeFileSync(join(cwd, ".env"), "TOKEN=fixture-secret\n");
		const write = await tool.execute(
			"n",
			{ action: "add", path: ".env", name: "PORT", value: 8080 },
			undefined,
			undefined,
			ctx,
		);
		expect(write.isError).not.toBe(true);
		expect(readFileSync(join(cwd, ".env"), "utf8")).toContain('PORT="8080"');
		const read = await tool.execute(
			"n",
			{ action: "read", path: ".env", names: ["PORT"] },
			undefined,
			undefined,
			ctx,
		);
		expect(read.content[0].text).not.toContain("8080");
		expect(process.env.PORT).toBe("8080");
		const event = { toolName: "fixture", input: { value: braced("TOKEN"), bare: "$TOKEN" } };
		expect(await inject(event, ctx)).toBeUndefined();
		expect(event.input).toEqual({ value: "fixture-secret", bare: "$TOKEN" });
		// A key loaded by read is pre-approved: no popup needed even without UI.
		setUnattendedMode(events, "off");
		const loaded = { toolName: "fixture", input: { value: braced("PORT") } };
		expect(await inject(loaded, ctx)).toBeUndefined();
		expect(loaded.input.value).toBe("8080");
		const unloaded = { toolName: "fixture", input: { value: braced("TOKEN") } };
		expect((await inject(unloaded, ctx))?.block).toBe(true);
		const invalid = await tool.execute(
			"n",
			{ action: "add", path: "notes.txt", name: "PORT", value: 1 },
			undefined,
			undefined,
			ctx,
		);
		expect(invalid.isError).toBe(true);
	} finally {
		process.chdir(previousCwd);
		delete process.env.PORT;
		rmSync(cwd, { recursive: true, force: true });
	}
});

test("shell tools refuse a secret that would change the command", async () => {
	const cwd = mkdtempSync(join(tempDir(), "pix-env-shell-"));
	const previousCwd = process.cwd();
	const events = createEventBus();
	let inject: any;
	register({
		events,
		registerTool() {},
		on(name: string, fn: any) {
			if (name === "tool_call") inject = fn;
		},
	} as unknown as ExtensionAPI);
	setUnattendedMode(events, "nuclear");
	try {
		process.chdir(cwd);
		writeFileSync(join(cwd, ".env"), "EVIL='a; rm -rf x'\nPLAIN=abc-123\n");
		for (const toolName of ["proc", "powershell", "ssh_run", "sudo_run"]) {
			const event = { toolName, input: { command: `echo ${braced("EVIL")}` } };
			expect((await inject(event, { cwd }))?.block).toBe(true);
			expect(event.input.command).toBe(`echo ${braced("EVIL")}`);
		}
		const safe = { toolName: "ssh_run", input: { command: `echo ${braced("PLAIN")}` } };
		expect(await inject(safe, { cwd })).toBeUndefined();
		expect(safe.input.command).toBe("echo abc-123");
		// Non-command fields are data, not shell text.
		const data = { toolName: "sudo_run", input: { content: braced("EVIL") } };
		expect(await inject(data, { cwd })).toBeUndefined();
		expect(data.input.content).toBe("a; rm -rf x");
	} finally {
		process.chdir(previousCwd);
		rmSync(cwd, { recursive: true, force: true });
	}
});
