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

it("runs /plan through arguments and select dialogs in RPC mode", async () => {
	const cwd = mkdtempSync(join(tempDir(), "plan-rpc-"));
	const sent: string[] = [];
	const states: unknown[] = [];
	const picks: ((options: string[]) => string | undefined)[] = [];
	let command!: (args: string, ctx: ExtensionContext) => Promise<void>;
	const pi = {
		appendEntry: (_type: string, data: unknown) => states.push(data),
		registerCommand: (_name: string, def: { handler: typeof command }) => {
			command = def.handler;
		},
		registerShortcut() {},
		on() {},
		sendUserMessage: (text: string) => sent.push(text),
	} as unknown as ExtensionAPI;
	const ctx = {
		cwd,
		mode: "rpc",
		ui: {
			setStatus() {},
			notify() {},
			theme: { fg: (_role: string, text: string) => text },
			select: async (_title: string, options: string[]) => picks.shift()?.(options),
		},
	} as unknown as ExtensionContext;
	try {
		registerPlanMode(pi);
		await command("on", ctx);
		await command("off", ctx);
		expect(states).toEqual([{ enabled: true }, { enabled: false }]);
		await command("new add login", ctx);
		expect(sent.pop()).toEndWith("add login");
		writeFileSync(join(cwd, ".pi/plans/a.md"), "---\ntitle: Auth\n---\n");
		picks.push(
			(o) => o[1],
			() => "Execute",
		);
		await command("", ctx);
		expect(sent.pop()).toContain(join(".pi", "plans", "a.md"));
		expect(states.at(-1)).toEqual({ enabled: false });
		await command("", ctx); // dismissed
		expect(sent).toEqual([]);
	} finally {
		rmSync(cwd, { recursive: true, force: true });
	}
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
