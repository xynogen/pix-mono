import { expect, test } from "bun:test";
import { confirmOverlay } from "../src/confirm.ts";
import { COMMAND_HINT, type SudoConfig, showOverlay } from "../src/gate-overlay.ts";
import { type SecretDialog, selectOverlay } from "../src/select-fallback.ts";

/** RPC host: custom() resolves undefined without building the component. */
function rpcUI(pick: (options: string[]) => string | undefined) {
	const asked: { title: string; options: string[] }[] = [];
	const opts: unknown[] = [];
	return {
		asked,
		opts,
		custom: async () => undefined,
		select: async (title: string, options: string[], o?: unknown) => {
			asked.push({ title, options });
			opts.push(o);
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

test("gate gives the host dialog no timer", async () => {
	const ui = rpcUI((o) => o[0]);
	await showOverlay(ui, { mode: "confirm", title: "Run", timeoutMs: 5 });
	expect(ui.opts).toEqual([{ signal: undefined }]);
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

const CHOICES = [
	{ value: "yes", label: "Allow", description: "" },
	{ value: "no", label: "Deny", description: "" },
];

function askRoot(replies: (string | undefined)[], extra: Partial<SudoConfig> = {}, pick = 0) {
	const ui = rpcUI((o) => o[pick]);
	const labels: string[] = [];
	const dialog: SecretDialog = {
		tool: () => "zenity",
		ask: async (_tool, { label }) => {
			labels.push(label);
			const value = replies.shift();
			return value === undefined ? { action: "cancelled" } : { action: "entered", value };
		},
	};
	const config: SudoConfig = { mode: "sudo", title: "Root", ...extra };
	return { ui, labels, result: selectOverlay(ui, config, CHOICES, ["yes"], dialog) };
}

test("password entry fails with a reason and never asks without a masked dialog", async () => {
	const ui = rpcUI((o) => o[0]);
	const dialog: SecretDialog = {
		tool: () => undefined,
		ask: async () => {
			throw new Error("must not open");
		},
	};
	await expect(
		selectOverlay(ui, { mode: "sudo", title: "Root" }, CHOICES, ["yes"], dialog),
	).rejects.toThrow("terminal");
	expect(ui.asked).toEqual([]);
});

test("password comes from the desktop dialog after approval, with retries", async () => {
	const run = askRoot(["bad", "good"], { validatePassword: async (pw) => pw === "good" });
	expect(await run.result).toEqual({ action: "approved", password: "good", choice: "yes" });
	expect(run.labels[1]).toContain("attempt 1 of 3");
	expect(JSON.stringify(run.ui.asked)).not.toContain("good");
});

test("a denied, cancelled or repeatedly wrong password never approves", async () => {
	const denied = askRoot(["pw"], {}, 1);
	expect(await denied.result).toEqual({ action: "denied", choice: "no" });
	expect(denied.labels).toEqual([]);
	expect(await askRoot([undefined]).result).toEqual({ action: "denied" });
	expect(await askRoot([" "]).result).toEqual({ action: "denied" });
	const wrong = askRoot(["a", "b", "c", "d"], { validatePassword: async () => false });
	expect(await wrong.result).toEqual({ action: "denied", passwordAttemptsExhausted: true });
	expect(wrong.labels).toHaveLength(3);
});

test("select shows the full command in place of the tool card hint", async () => {
	const ui = rpcUI((o) => o[0]);
	await showOverlay(ui, {
		mode: "confirm",
		title: "Root",
		body: [COMMAND_HINT, "Host: a"],
		command: "apt update &&\napt upgrade",
	});
	expect(ui.asked[0]?.title).toBe("Root\nHost: a\nCommand: apt update &&\napt upgrade");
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

test("password uses the client input only after the opt-in", async () => {
	const config: SudoConfig = { mode: "sudo", title: "Root" };
	const ui = { ...rpcUI((o) => o[0]), input: async () => "hunter2" };
	const dialog: SecretDialog = {
		tool: () => "zenity",
		ask: async () => ({ action: "cancelled" }),
	};
	const choices = [{ value: "yes", label: "Allow", description: "" }];
	const run = (inClient: boolean) =>
		selectOverlay(ui, config, choices, ["yes"], { ...dialog, inClient: () => inClient });

	expect(await run(false)).toEqual({ action: "denied" });
	expect(await run(true)).toEqual({ action: "approved", password: "hunter2", choice: "yes" });
});
