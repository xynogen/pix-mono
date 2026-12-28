import { expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createEventBus, type ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { tempDir } from "@xynogen/pix-runtime/paths";
import register from "../src/extension.ts";

test("abort closes the RPC secret approval and blocks the tool call", async () => {
	const cwd = mkdtempSync(join(tempDir(), "pix-env-abort-"));
	const previousCwd = process.cwd();
	let toolCall: any;
	register({
		events: createEventBus(),
		registerTool() {},
		on(name: string, fn: any) {
			if (name === "tool_call") toolCall = fn;
		},
	} as unknown as ExtensionAPI);
	const controller = new AbortController();
	const ui = {
		// RPC: custom() answers undefined, so the overlay asks through select().
		custom: async () => undefined,
		// Settles only on abort, like an RPC prompt that the user does not answer.
		select: (_title: string, _options: string[], opts?: { signal?: AbortSignal }) =>
			new Promise<undefined>((resolve) => {
				opts?.signal?.addEventListener("abort", () => resolve(undefined));
				queueMicrotask(() => controller.abort());
			}),
	};
	try {
		process.chdir(cwd);
		writeFileSync(join(cwd, ".env"), "TOKEN=fixture-secret\n");
		const input = { value: `${String.fromCharCode(36, 123)}TOKEN}` };
		const result = await toolCall(
			{ toolName: "fixture", input },
			{ cwd, hasUI: true, ui, signal: controller.signal },
		);
		expect(result?.block).toBe(true);
		expect(input.value).not.toContain("fixture-secret");
	} finally {
		process.chdir(previousCwd);
		rmSync(cwd, { recursive: true, force: true });
	}
}, 2000);
