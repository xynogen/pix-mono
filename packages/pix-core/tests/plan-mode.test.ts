import { describe, expect, it } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, utimesSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
	CustomEditor,
	type ExtensionAPI,
	type ExtensionContext,
	type ToolCallEvent,
	type ToolCallEventResult,
} from "@earendil-works/pi-coding-agent";
import type { EditorTheme, TUI } from "@earendil-works/pi-tui";
import { setIconMode } from "@xynogen/pix-pretty/icon-catalog";
import { tempDir } from "@xynogen/pix-runtime/paths";
import { canSymlink } from "@xynogen/pix-runtime/testing";
import registerPlanMode, {
	attachModeKeys,
	isPlanPath,
	listPlans,
	modeStatus,
	parsePlan,
} from "../src/plan-mode.ts";

it("keeps tools available and guards edit/write inside this project's plan directory", async () => {
	const cwd = mkdtempSync(join(tempDir(), "plan-guard-"));
	const active = ["read", "write", "edit", "bash", "codemode", "tool_search"];
	const selections: string[][] = [];
	const entries: Array<{ type: string; customType: string; data: unknown }> = [];
	const starts: Array<(event: never, ctx: ExtensionContext) => unknown> = [];
	let toggle!: (ctx: ExtensionContext) => unknown;
	let guard!: (
		event: ToolCallEvent,
		ctx: ExtensionContext,
	) => Promise<ToolCallEventResult | undefined>;
	const pi = {
		getActiveTools: () => [...active],
		setActiveTools: (names: string[]) => selections.push(names),
		appendEntry: (customType: string, data: unknown) =>
			entries.push({ type: "custom", customType, data }),
		registerCommand() {},
		registerShortcut: (_key: unknown, shortcut: { handler: typeof toggle }) => {
			toggle = shortcut.handler;
		},
		on: (name: string, handler: unknown) => {
			if (name === "tool_call") guard = handler as typeof guard;
			if (name === "session_start") starts.push(handler as (typeof starts)[number]);
		},
	} as unknown as ExtensionAPI;
	const ctx = {
		cwd,
		mode: "print",
		ui: { setStatus() {}, notify() {}, theme: { fg: (_role: string, text: string) => text } },
		sessionManager: { getEntries: () => entries },
	} as unknown as ExtensionContext;
	const call = (toolName: string, path?: string) =>
		guard(
			{ type: "tool_call", toolCallId: "test", toolName, input: { path } } as ToolCallEvent,
			ctx,
		);
	try {
		registerPlanMode(pi);
		toggle(ctx);
		for (const toolName of [...active, "grep", "ask_user", "subagent", "mcp_tool"]) {
			if (toolName === "edit" || toolName === "write") continue;
			expect(await call(toolName)).toBeUndefined();
		}
		expect(selections).toEqual([]);
		for (const toolName of ["edit", "write"]) {
			for (const path of [".pi/plans/new.md", join(cwd, ".pi/plans/new.md")]) {
				expect(await call(toolName, path)).toBeUndefined();
			}
			for (const path of [
				"src/code.ts",
				".pi/plans",
				".pi/plans/../outside.md",
				".pi/plans-other/plan.md",
				join(cwd, "other-project/.pi/plans/plan.md"),
				join(cwd, "../other-project/.pi/plans/plan.md"),
			]) {
				expect(await call(toolName, path)).toMatchObject({
					block: true,
					reason: expect.any(String),
				});
			}
		}
		if (canSymlink()) {
			const outside = join(cwd, "outside");
			mkdirSync(outside);
			writeFileSync(join(outside, "plan.md"), "Do not edit");
			symlinkSync(outside, join(cwd, ".pi/plans/linked"), "dir");
			symlinkSync(join(outside, "plan.md"), join(cwd, ".pi/plans/linked.md"), "file");
			for (const toolName of ["edit", "write"]) {
				for (const path of [".pi/plans/linked/new.md", ".pi/plans/linked.md"]) {
					expect(await call(toolName, path)).toMatchObject({
						block: true,
						reason: expect.any(String),
					});
				}
			}
		}
		registerPlanMode(pi);
		for (const start of starts) await start({} as never, ctx);
		expect(await call("edit", "src/code.ts")).toMatchObject({ block: true });
		expect(await call("codemode")).toBeUndefined();
		expect(selections).toEqual([]);
		toggle(ctx);
		for (const toolName of ["edit", "write"])
			expect(await call(toolName, "src/code.ts")).toBeUndefined();
		expect(selections).toEqual([]);
	} finally {
		rmSync(cwd, { recursive: true, force: true });
	}
});

it("in RPC restores plan mode, guards writes and offers /plan without keys", async () => {
	const handlers = new Map<string, Array<(event: unknown, ctx: unknown) => unknown>>();
	const controls: string[] = [];
	const notices: string[] = [];
	registerPlanMode(
		{
			on: (name: string, handler: (event: unknown, ctx: unknown) => unknown) =>
				handlers.set(name, [...(handlers.get(name) ?? []), handler]),
			registerCommand: () => controls.push("command"),
			registerShortcut: () => controls.push("shortcut"),
		} as unknown as ExtensionAPI,
		true,
	);
	const ctx = {
		mode: "rpc",
		cwd: tempDir(),
		sessionManager: {
			getEntries: () => [{ type: "custom", customType: "pix-plan-mode", data: { enabled: true } }],
		},
		ui: {
			setStatus() {},
			theme: { fg: (_role: string, text: string) => text },
			notify: (message: string) => notices.push(message),
		},
	};
	for (const start of handlers.get("session_start") ?? []) await start({}, ctx);
	const guard = handlers.get("tool_call")?.[0];
	expect(await guard?.({ toolName: "edit", input: { path: "src/a.ts" } }, ctx)).toMatchObject({
		block: true,
	});
	expect(controls).toEqual(["command"]);
	expect(notices).toEqual([expect.stringContaining("Plan mode is on")]);
});

it("in RPC /plan sends a new plan goal and turns plan mode off with plain dialogs", async () => {
	let handler: ((args: string, ctx: unknown) => Promise<void>) | undefined;
	const sent: string[] = [];
	const notices: string[] = [];
	registerPlanMode(
		{
			on() {},
			appendEntry() {},
			sendUserMessage: (text: string) => sent.push(text),
			registerCommand: (_name: string, command: { handler: typeof handler }) => {
				handler = command.handler;
			},
		} as unknown as ExtensionAPI,
		true,
	);
	const answers = ["+ New plan", "Turn plan mode off"];
	const ctx = {
		mode: "rpc",
		cwd: tempDir(),
		ui: {
			setStatus() {},
			theme: { fg: (_role: string, text: string) => text },
			notify: (message: string) => notices.push(message),
			select: async () => answers.shift(),
			input: async () => "add a cache",
		},
	};
	await handler?.("", ctx);
	expect(sent).toEqual([expect.stringMatching(/PLAN MODE[\s\S]*add a cache$/)]);
	await handler?.("", ctx);
	expect(notices.at(-1)).toStartWith("Plan mode off");
});

describe("listPlans", () => {
	it("sorts by modification time, newest first, then by file name", () => {
		const cwd = mkdtempSync(join(tempDir(), "plan-order-"));
		const dir = join(cwd, ".pi", "plans");
		try {
			mkdirSync(dir, { recursive: true });
			for (const [file, time] of [
				["z-old.md", 1000],
				["a-new.md", 2000],
				["b-new.md", 2000],
			] as const) {
				const path = join(dir, file);
				writeFileSync(path, "# Plan");
				utimesSync(path, time, time);
			}
			expect(listPlans(cwd).map((plan) => plan.file)).toEqual(["b-new.md", "a-new.md", "z-old.md"]);
		} finally {
			rmSync(cwd, { recursive: true, force: true });
		}
	});
});

describe("modeStatus", () => {
	it("plan shows its icon in warning, normal shows another icon in muted", () => {
		setIconMode("ascii");
		const fg = (role: string, text: string) => `<${role}>${text}`;
		expect(modeStatus(true, fg)).toBe("<warning>P");
		expect(modeStatus(false, fg)).toBe("<muted>>");
	});
});

describe("attachModeKeys", () => {
	it("keeps both Pix and Pi thinking shortcuts from cycling with a draft", () => {
		const tui = { requestRender() {} } as unknown as TUI;
		// SAFETY: CustomEditor only calls matches() on the keybinding manager.
		const keybindings = {
			matches: (data: string, action: string) =>
				action === "app.thinking.cycle" && ["\t", "\x07"].includes(data),
		} as ConstructorParameters<typeof CustomEditor>[2];
		const editor = new CustomEditor(
			tui,
			{ borderColor: (t: string) => t, selectList: {} } as EditorTheme,
			keybindings,
		);
		let toggles = 0;
		let cycles = 0;
		editor.onAction("app.thinking.cycle", () => cycles++);
		attachModeKeys(editor, () => toggles++);
		editor.handleInput("\t");
		editor.handleInput("\x1b[Z");
		expect({ toggles, cycles, text: editor.getText() }).toEqual({
			toggles: 1,
			cycles: 1,
			text: "",
		});
		editor.handleInput("a");
		editor.handleInput("\t");
		editor.handleInput("\x07");
		editor.handleInput("\x1b[Z");
		expect({ toggles, cycles }).toEqual({ toggles: 2, cycles: 1 });
		expect(editor.getText()).toBe("a");
		editor.setText("");
		editor.handleInput("\x07");
		expect(cycles).toBe(2);
	});
});

describe("parsePlan", () => {
	it("reads title, description, and body from frontmatter", () => {
		const p = parsePlan("a.md", "---\ntitle: Auth\ndescription: Add login\n---\n# Plan\nstep");
		expect(p).toEqual({
			file: "a.md",
			title: "Auth",
			description: "Add login",
			body: "# Plan\nstep",
		});
	});

	it("falls back to the file name without frontmatter", () => {
		expect(parsePlan("2025-01-01-x.md", "# body")).toMatchObject({
			title: "2025-01-01-x",
			body: "# body",
		});
	});
});

describe("isPlanPath", () => {
	it("accepts files inside .pi/plans", () => {
		expect(isPlanPath("/p", ".pi/plans/a.md")).toBe(true);
		expect(isPlanPath("/p", "/p/.pi/plans/a.md")).toBe(true);
	});

	it("rejects paths outside .pi/plans", () => {
		expect(isPlanPath("/p", "src/a.ts")).toBe(false);
		expect(isPlanPath("/p", ".pi/plans/../x.md")).toBe(false);
	});
});
