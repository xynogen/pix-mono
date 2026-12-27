import { expect, test } from "bun:test";
import { confirmOverlay } from "../src/confirm.ts";
import { showOverlay } from "../src/gate-overlay.ts";

/** RPC host: custom() resolves undefined without building the component. */
function rpcUI(pick: (options: string[]) => string | undefined, delayMs = 0) {
	const asked: { title: string; options: string[] }[] = [];
	return {
		asked,
		custom: async () => undefined,
		select: async (title: string, options: string[]) => {
			asked.push({ title, options });
			await Bun.sleep(delayMs);
			return pick(options);
		},
	};
}

test("gate asks through select and maps the picked choice", async () => {
	const ui = rpcUI((o) => o[1]);
	const result = await showOverlay(ui, {
		mode: "confirm",
		title: "Run",
		body: ["\x1b[31mHost: a\x1b[0m"],
		approveValue: ["yes", "session"],
		choices: [
			{ value: "yes", label: "Allow", description: "" },
			{ value: "session", label: "Allow session", description: "" },
			{ value: "no", label: "Deny", description: "" },
		],
	});
	expect(result).toEqual({ action: "approved", choice: "session" });
	expect(ui.asked).toEqual([
		{ title: "Run\nHost: a", options: ["Allow", "Allow session", "Deny"] },
	]);
});

test("gate denies on deny, dismissal and unknown answers", async () => {
	const config = { mode: "confirm", title: "Run", timeoutMs: 60_000 } as const;
	expect(
		await showOverlay(
			rpcUI((o) => o[1]),
			config,
		),
	).toEqual({ action: "denied", choice: "no" });
	expect(
		await showOverlay(
			rpcUI(() => undefined),
			config,
		),
	).toEqual({ action: "denied" });
	expect(
		await showOverlay(
			rpcUI(() => "other"),
			config,
		),
	).toEqual({ action: "denied" });
});

test("gate reports an expired dialog as a timeout", async () => {
	const ui = rpcUI(() => undefined, 20);
	expect(await showOverlay(ui, { mode: "confirm", title: "Run", timeoutMs: 5 })).toEqual({
		action: "timeout",
	});
});

test("an approval that arrives after an abort is denied", async () => {
	const controller = new AbortController();
	const ui = rpcUI((o) => {
		controller.abort();
		return o[0];
	});
	expect(
		await showOverlay(ui, { mode: "confirm", title: "Run", signal: controller.signal }),
	).toEqual({ action: "denied" });
});

test("password entry fails with a reason and never asks", async () => {
	const ui = rpcUI((o) => o[0]);
	await expect(showOverlay(ui, { mode: "sudo", title: "Root" })).rejects.toThrow("terminal");
	expect(ui.asked).toEqual([]);
});

test("confirm asks through select", async () => {
	expect(
		await confirmOverlay(
			rpcUI((o) => o[0]),
			{ title: "Update?" },
		),
	).toBe(true);
	expect(
		await confirmOverlay(
			rpcUI((o) => o[1]),
			{ title: "Update?" },
		),
	).toBe(false);
	expect(
		await confirmOverlay(
			rpcUI(() => undefined),
			{ title: "Update?" },
		),
	).toBe(false);
});
