import { expect, test } from "bun:test";
import { confirmOverlay } from "../src/confirm.ts";
import { COMMAND_HINT, type SudoConfig, showOverlay } from "../src/gate-overlay.ts";
import { dialogUI } from "../src/host-ui.ts";
import { commandBlocks, commandLines, selectOverlay } from "../src/select-fallback.ts";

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
		{ title: "> [!NOTE]\n> **Run**\n> \n> Host: a", options: ["Allow", "Allow session", "Deny"] },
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
	const labels: string[] = [];
	const ui = {
		...rpcUI((o) => o[pick]),
		input: async (title: string) => {
			labels.push(title);
			return replies.shift();
		},
	};
	const config: SudoConfig = { mode: "sudo", title: "Root", ...extra };
	return { ui, labels, result: selectOverlay(ui, config, CHOICES, ["yes"]) };
}

test("password entry fails with a reason when the host has no text input", async () => {
	const ui = rpcUI((o) => o[0]);
	await expect(
		selectOverlay(ui, { mode: "sudo", title: "Root" }, CHOICES, ["yes"]),
	).rejects.toThrow("terminal");
	expect(ui.asked).toEqual([]);
});

test("password comes from the client input after approval, with retries", async () => {
	const run = askRoot(["bad", "good"], { validatePassword: async (pw) => pw === "good" });
	expect(await run.result).toEqual({ action: "approved", password: "good", choice: "yes" });
	expect(run.labels[0]).toContain("(NOT masked)");
	expect(run.labels[1]).toContain("attempt 1 of 3");
	expect(JSON.stringify(run.ui.asked)).not.toContain("good");
});

test("a denied, cancelled or repeatedly wrong password never approves", async () => {
	const denied = askRoot(["pw"], {}, 1);
	expect(await denied.result).toEqual({ action: "denied", choice: "no" });
	expect(denied.labels).toEqual([]);
	await expect(askRoot([undefined]).result).rejects.toThrow("No value received");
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
	expect(ui.asked[0]?.title).toBe(
		"> [!NOTE]\n> **Root**\n> \n> Host: a\n\n```sh\napt update &&\napt upgrade\n```",
	);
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

test("prompt text cannot format the card or close the command block", async () => {
	const ui = rpcUI((o) => o[0]);
	await showOverlay(ui, {
		mode: "confirm",
		title: "**Safe** ![x](a)",
		command: "echo ```\n**Approved**",
	});
	expect(ui.asked[0]?.title).toBe(
		"> [!NOTE]\n> **\\*\\*Safe\\*\\* \\!\\[x\\](a)**\n\n````sh\necho ```\n**Approved**\n````",
	);
});

test("plain dialogs are markdown in RPC only; URLs stay literal and options stay", async () => {
	const seen: unknown[] = [];
	const host = {
		select: async (title: string, options: string[]) => void seen.push(title, options) as undefined,
		input: async () => undefined,
		confirm: async (title: string, message: string) => seen.push(title, message) > 0,
	};
	const ui = dialogUI({ mode: "rpc", ui: host });
	await ui.select("MCP Request\nhttps://a.dev/x_y", ["a_b"]);
	await ui.confirm("Approve", "Server: a_b");
	expect(seen).toEqual([
		"> [!NOTE]\n> **MCP Request**\n> \n> ```\n> https://a.dev/x_y\n> ```",
		["a_b"],
		"> [!NOTE]\n> **Approve**",
		"Server: a\\_b",
	]);
});
test("the accent picks the block color", async () => {
	const ui = rpcUI((o) => o[0]);
	for (const accent of ["error", "warning", "accent"])
		await showOverlay(ui, { mode: "confirm", title: "Run", accent });
	expect(ui.asked.map((a) => a.title.split("\n")[0])).toEqual([
		"> [!CAUTION]",
		"> [!WARNING]",
		"> [!NOTE]",
	]);
});

test("breaks a command at separators, but never inside quotes or unclear syntax", () => {
	expect(commandLines("a 2>&1 | b; c && d || e;")).toBe("a 2>&1 | b;\nc &&\nd ||\ne;");
	for (const same of [
		"grep 'x;y' f",
		'echo "a && \\" ; b"',
		"find . -exec rm {} \\; -print",
		"echo $(a; b)",
		"cat <<E\na; b\nE",
		"ls # a; rm x",
	])
		expect(commandLines(same)).toBe(same);
});

test("colors a heredoc body in its own language without its markers", () => {
	const command = "cd a; cat > /tmp/a.py <<'E'\nimport re\nE\npython3 /tmp/a.py";
	expect(commandBlocks(command)).toBe(
		"```sh\ncd a;\ncat > /tmp/a.py\n```\n\n```python\nimport re\n```\n\n```sh\npython3 /tmp/a.py\n```",
	);
	expect(commandBlocks("cat > notes <<E\nhi\nE")).toStartWith("```sh\ncat > notes");
});

test("keeps the markers when the shell expands the script", () => {
	const card = commandBlocks('python3 <<E\nprint("$HOME")\nE');
	expect(card).toContain("<<E");
	expect(card).toContain("```sh\nE\n```");
});

test("breaks shell lines after a heredoc, but not inside an open quote", () => {
	expect(commandBlocks("python3 <<E\n1\nE\nls; rm -rf x")).toContain("```sh\nls;\nrm -rf x\n```");
	const quoted = "python3 <<E\n1\nE\necho 'a\nb; c'";
	expect(commandBlocks(quoted)).toContain("echo 'a\nb; c'");
});
