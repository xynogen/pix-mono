import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { KeybindingsManager, TUI_KEYBINDINGS } from "@earendil-works/pi-tui";
import { getIconMode, icon, setIconMode } from "@xynogen/pix-pretty/icon-catalog";
import { pixRuntime } from "@xynogen/pix-runtime/config";
import { captureRows, roleTheme, withUiFixture } from "../../../scripts/ui-capture.ts";
import {
	buildRows,
	nextState,
	TOOL_STATES,
	type ToggleOps,
	type ToolRow,
	type ToolState,
	toggleTool,
} from "../src/rows.ts";
import registerToolbox, { disabledFromState, loadedFromState } from "../src/toolbox.ts";

// ─── Fixtures ───────────────────────────────────────────────────────────────

const toolInfo = (name: string, source = "builtin", exposure = "direct") =>
	({
		name,
		exposure,
		description: `${name} does things.`,
		parameters: {},
		sourceInfo: { source, path: "", scope: "user", origin: "package" },
	}) as never;

const mcpToolInfo = (name: string) => toolInfo(name, "mcp:context7");

// ─── buildRows ──────────────────────────────────────────────────────────────

describe("buildRows", () => {
	test("includes always-on tools as a fixed group", () => {
		const rows = buildRows([
			toolInfo("bash"),
			toolInfo("edit"),
			toolInfo("read"),
			toolInfo("write"),
			toolInfo("tool_search"),
			toolInfo("codemode"),
			toolInfo("grep"),
		]);
		expect(rows.map((r) => r.name)).toEqual([
			"bash",
			"codemode",
			"edit",
			"read",
			"tool_search",
			"write",
			"grep",
		]);
		expect(rows.every((r) => !r.mcp)).toBe(true);
	});

	test("flags MCP tools", () => {
		const rows = buildRows([mcpToolInfo("ctx_search")]);
		expect((rows[0] as ToolRow).mcp).toBe(true);
	});

	test("separates deferred tools from direct tools", () => {
		const rows = buildRows([toolInfo("hunk", "extension", "deferred"), toolInfo("ls")]);
		expect(rows.map((row) => [row.name, row.exposure])).toEqual([
			["ls", "direct"],
			["hunk", "deferred"],
		]);
	});

	test("puts MCP tools after normal tools, deferred last in each group", () => {
		const rows = buildRows([
			mcpToolInfo("a_mcp"),
			toolInfo("z_tool"),
			toolInfo("b_deferred", "extension", "deferred"),
			toolInfo("c_mcp", "mcp:x", "deferred"),
		]);
		expect(rows.map((r) => r.name)).toEqual(["z_tool", "b_deferred", "a_mcp", "c_mcp"]);
	});

	test("groups by capability, then live state and name", () => {
		const state: Record<string, ToolState> = {
			b_on: "enabled",
			a_off: "disabled",
			c_defer: "deferred",
			a_defer: "deferred",
			a_on: "enabled",
			m_on: "enabled",
		};
		const rows = buildRows(
			[
				toolInfo("a_off"),
				toolInfo("c_defer", "extension", "deferred"),
				mcpToolInfo("m_on"),
				toolInfo("b_on", "extension", "deferred"),
				toolInfo("a_defer", "extension", "deferred"),
				toolInfo("a_on"),
			],
			(name) => state[name] ?? "enabled",
		);
		expect(rows.map((r) => r.name)).toEqual([
			"a_on",
			"a_off",
			"b_on",
			"a_defer",
			"c_defer",
			"m_on",
		]);
	});

	test("empty input returns empty", () => {
		expect(buildRows([])).toEqual([]);
	});
});

// ─── toggleTool / nextState ─────────────────────────────────────────────────

describe("toggleTool", () => {
	const rows: ToolRow[] = [
		{ name: "read", description: "Read.", mcp: false },
		{ name: "ls", description: "List.", mcp: false },
		{ name: "hunk", description: "Review.", mcp: false, exposure: "deferred" },
	];
	const makeOps = (current: ToolState) => {
		const calls: string[] = [];
		const ops: ToggleOps = {
			stateOf: () => current,
			setState: (n, s) => {
				calls.push(`${n}:${s}`);
				return s !== current;
			},
		};
		return { ops, calls };
	};

	test("sets each state and reports it", () => {
		const { ops, calls } = makeOps("enabled");
		expect(toggleTool("deferred", "hunk", rows, ops)).toMatch(/^hunk deferred — tool_search/);
		expect(toggleTool("disabled", "ls", rows, ops)).toMatch(/^ls disabled — blocked/);
		expect(calls).toEqual(["hunk:deferred", "ls:disabled"]);
	});

	test("refuses to defer a direct tool or change an always-on tool", () => {
		const { ops, calls } = makeOps("enabled");
		expect(toggleTool("deferred", "ls", rows, ops)).toMatch(/cannot be deferred/);
		expect(toggleTool("disabled", "read", rows, ops)).toBe("read is always on.");
		expect(calls).toEqual([]);
	});

	test("unknown tool and same state", () => {
		const { ops } = makeOps("enabled");
		expect(toggleTool("enabled", "nope", rows, ops)).toBe('Unknown tool "nope".');
		expect(toggleTool("enabled", "ls", rows, ops)).toBe("ls is already enabled.");
	});
});

describe("nextState", () => {
	test("cycles through three states for deferred tools, two for direct tools", () => {
		const deferred: ToolRow = { name: "hunk", description: "", mcp: false, exposure: "deferred" };
		const direct: ToolRow = { name: "grep", description: "", mcp: false };
		expect(TOOL_STATES.map((s) => nextState(deferred, s))).toEqual([
			"deferred",
			"disabled",
			"enabled",
		]);
		expect(nextState(direct, "enabled")).toBe("disabled");
		expect(nextState(direct, "disabled")).toBe("enabled");
	});
});

// ─── Integration: /pix → Tools ──────────────────────────────────────────────

// Isolate unified settings from the user's config.
let tmpAgentDir: string;
let fixture: Awaited<ReturnType<typeof withUiFixture>>;
beforeAll(async () => {
	fixture = await withUiFixture();
	tmpAgentDir = fixture.agentDir;
});
afterAll(async () => {
	try {
		await fixture.runtime.flush();
	} finally {
		await fixture.restore();
	}
});

function makeHost(
	toolNames: string[],
	deferred: string[] = [],
	mcp: string[] = [],
	/** Direct tools the host left inactive (defaultActive: false, or a restored branch). */
	inactive: string[] = [],
) {
	const handlers: Record<string, Array<(p: unknown) => unknown>> = {};
	let active: string[] = toolNames.filter(
		(name) => !deferred.includes(name) && !inactive.includes(name),
	);
	const commands: string[] = [];
	let openSettings: ((ctx: unknown) => Promise<void>) | undefined;
	const pi = {
		on(ev: string, fn: (p: unknown) => unknown) {
			if (!handlers[ev]) handlers[ev] = [];
			handlers[ev].push(fn);
		},
		emit(ev: string, payload: unknown, ctx?: unknown) {
			return Promise.all(
				(handlers[ev] ?? []).map((f) => (f as (...args: unknown[]) => unknown)(payload, ctx)),
			);
		},
		getAllTools() {
			return toolNames.map((name) => ({
				name,
				exposure: deferred.includes(name) ? "deferred" : "direct",
				description: `${name} does things.`,
				parameters: {},
				sourceInfo: { source: mcp.includes(name) ? "mcp:context7" : "builtin" },
			}));
		},
		getActiveTools() {
			return active;
		},
		setActiveTools(names: string[]) {
			active = [...names];
		},
		getCommands() {
			return [];
		},
		events: {
			emit() {},
			on(channel: string, listener: (data: unknown) => void) {
				if (channel !== "pix:settings") return;
				const entries = new Map<string, { open(ctx: unknown): Promise<void> }>();
				listener(entries);
				const settings = entries.get("pix-toolbox");
				if (settings) openSettings = settings.open;
			},
		},
		appendEntry() {},
		registerTool() {},
		registerCommand(name: string) {
			commands.push(name);
		},
	} as never;
	const emit = (ev: string, payload: unknown, ctx?: unknown) =>
		Promise.all(
			(handlers[ev] ?? []).map((f) => (f as (...args: unknown[]) => unknown)(payload, ctx)),
		);
	const open = (ctx: unknown) => (openSettings as (ctx: unknown) => Promise<void>)(ctx);
	return {
		pi,
		emit,
		commands,
		getActive: () => active,
		open,
		/** Search the picker for `name`, then press the state hotkey. */
		set: (state: ToolState, name: string) =>
			open({
				ui: {
					notify() {},
					async custom(build: (...a: unknown[]) => { handleInput(d: string): void }) {
						const view = build(
							{ terminal: { rows: 40 }, requestRender() {} },
							roleTheme(),
							new KeybindingsManager(TUI_KEYBINDINGS),
							() => {},
						);
						view.handleInput("/");
						for (const ch of name) view.handleInput(ch);
						view.handleInput("\r"); // keep the query; keys act on rows again
						view.handleInput(HOTKEY[state]);
						return null;
					},
				},
			}),
	};
}

const HOTKEY: Record<ToolState, string> = { enabled: "\x05", deferred: "\x06", disabled: "\x04" };

describe("/pix → Tools", () => {
	const ALL = ["read", "write", "bash", "ls", "fetch"];
	const statePath = () => join(tmpAgentDir, "pix.json");

	async function boot(
		tools = ALL,
		deferred: string[] = [],
		mcp: string[] = [],
		inactive: string[] = [],
	) {
		await pixRuntime().flush();
		rmSync(statePath(), { force: true });
		await pixRuntime().reload();
		const host = makeHost(tools, deferred, mcp, inactive);
		registerToolbox(host.pi);
		await host.emit("session_start", {}, {});
		return host;
	}

	test("registers Tools in /pix, not a /toolbox command", async () => {
		expect((await boot()).commands).toEqual(["pix"]);
	});

	test("deferred tools start deferred; direct tools start enabled", async () => {
		const host = await boot([...ALL, "hunk"], ["hunk"]);
		expect(host.getActive()).toEqual(ALL);
	});

	test("enable, defer and disable a deferred tool; the choice survives a new session", async () => {
		const host = await boot([...ALL, "hunk"], ["hunk"]);
		await host.set("enabled", "hunk");
		expect(host.getActive()).toEqual([...ALL, "hunk"]);

		await pixRuntime().flush();
		const next = makeHost([...ALL, "hunk"], ["hunk"]);
		registerToolbox(next.pi);
		await next.emit("session_start", {}, {});
		expect(next.getActive()).toEqual([...ALL, "hunk"]);

		await next.set("deferred", "hunk");
		expect(next.getActive()).toEqual(ALL);
		await pixRuntime().flush();
		expect(JSON.parse(readFileSync(statePath(), "utf-8")).toolbox).toMatchObject({
			disabledTools: [],
			loadedTools: [],
		});

		await next.set("disabled", "hunk");
		await pixRuntime().flush();
		expect(JSON.parse(readFileSync(statePath(), "utf-8")).toolbox).toMatchObject({
			disabledTools: ["hunk"],
		});
	});

	test("a disabled tool is blocked, and a tool_search load of it is undone", async () => {
		const host = await boot([...ALL, "hunk"], ["hunk"]);
		await host.set("disabled", "hunk");
		const [block] = (await host.emit("tool_call", { toolName: "hunk" })) as Array<{
			block?: boolean;
		}>;
		expect(block?.block).toBe(true);
		const [allow] = await host.emit("tool_call", { toolName: "ls" });
		expect(allow).toBeUndefined();

		(host.pi as { setActiveTools(n: string[]): void }).setActiveTools([...ALL, "hunk"]); // what tool_search does
		await host.emit("tool_execution_end", { toolName: "tool_search" });
		expect(host.getActive()).toEqual(ALL);
	});

	test("keeps a direct tool the host left inactive off until the user enables it", async () => {
		const host = await boot([...ALL, "powershell"], [], [], ["powershell"]);
		expect(host.getActive()).toEqual(ALL);
		await host.emit("session_tree", {}, {});
		expect(host.getActive()).toEqual(ALL);
		await host.set("enabled", "powershell");
		expect(host.getActive()).toEqual([...ALL, "powershell"]);
	});

	test("opens interactive picker when ctx.ui.custom exists", async () => {
		const host = await boot();
		let customCalled = 0;
		const notes: string[] = [];
		const ctx = {
			ui: {
				notify(text: string) {
					notes.push(text);
				},
				async custom() {
					customCalled++;
					return null;
				},
			},
		} as never;
		await host.open(ctx);
		expect(customCalled).toBe(1);
		expect(notes.length).toBe(0);
	});

	test("W1 capture: real picker states, tabs, filter and completed save", async () => {
		const host = await boot([...ALL, "hunk", "ctx_docs"], ["hunk"], ["ctx_docs"]);
		await host.set("disabled", "ls");
		await fixture.runtime.flush();
		let renders = 0;
		let completed = false;
		try {
			await host.open({
				ui: {
					notify() {},
					custom: (
						build: (...args: any[]) => {
							render(w: number): readonly string[];
							handleInput(d: string): void;
						},
					) =>
						new Promise<null>((resolve, reject) => {
							const view = build(
								{
									terminal: { rows: 24 },
									requestRender() {
										renders++;
									},
								},
								roleTheme(),
								new KeybindingsManager(TUI_KEYBINDINGS),
								(value: null) => {
									completed = true;
									resolve(value);
								},
							);
							try {
								const screen = (name: string) =>
									expect(captureRows(view, { width: 80, surface: "component" })).toMatchSnapshot(
										name,
									);
								screen("tools three states");
								expect(captureRows(view, { width: 120, surface: "component" })).toMatchSnapshot(
									"wide tools",
								);
								view.handleInput("`");
								screen("MCP tab");
								view.handleInput("\x04");
								expect(host.getActive()).not.toContain("ctx_docs");
								screen("disabled status");
								view.handleInput("/");
								view.handleInput("zzzz");
								screen("no match search");
								view.handleInput("\x1b"); // clears the query
								view.handleInput("\x1b"); // closes
							} catch (error) {
								reject(error);
							}
						}),
				},
			});
			expect(completed).toBe(true);
			expect(renders).toBeGreaterThan(0);
			await fixture.runtime.flush();
			expect(JSON.parse(readFileSync(statePath(), "utf-8")).toolbox.disabledTools).toEqual([
				"ctx_docs",
				"ls",
			]);
		} finally {
			await fixture.runtime.flush();
		}
	});

	test("picker: tabs split tools and MCP, ctrl keys set state, selection stays", async () => {
		const host = await boot([...ALL, "hunk", "ctx_docs"], ["hunk"], ["ctx_docs"]);
		type View = { render(w: number): readonly string[]; handleInput(d: string): void };
		let view: View | undefined;
		const theme = {
			fg: (_c: string, s: string) => s,
			bg: (_c: string, s: string) => s,
			bold: (s: string) => s,
		};
		const ctx = {
			ui: {
				notify() {},
				async custom(f: (...a: unknown[]) => View) {
					view = f(
						{ terminal: { rows: 40 }, requestRender() {} },
						theme,
						new KeybindingsManager(TUI_KEYBINDINGS),
						() => {},
					);
					return null;
				},
			},
		} as never;
		await host.open(ctx);
		const v = view as View;
		const screen = () => v.render(100).join("\n");
		const selected = () => v.render(100).find((l) => l.includes("→")) ?? "";

		// Rows: bash, read, write (always-on), fetch, ls (direct), hunk (deferrable).
		expect(selected()).toContain(icon("lock"));
		expect(selected()).toMatch(/always-on +fixed on/);
		expect(screen()).toContain("Always-on · fixed enabled");
		const fixedActive = [...host.getActive()];
		for (const key of [" ", "\x04", "\x06", "\x05"]) v.handleInput(key);
		expect(host.getActive()).toEqual(fixedActive);
		expect(screen()).not.toContain("^D disable");

		for (let i = 0; i < 3; i++) v.handleInput("\x1b[B");
		expect(selected()).toContain(icon("audio.play"));
		expect(screen()).toContain("Direct · enabled / disabled only");
		expect(screen()).not.toContain("^F defer");
		v.handleInput("\x06");
		expect(host.getActive()).toContain("fetch");
		expect(screen()).toMatch(/● Tools \(3 adjustable \+ 3 always-on\).*○ MCP \(1\)/);
		// `tab` belongs to the /pix tab bar: it never switches these sub-tabs.
		v.handleInput("\t");
		expect(screen()).not.toMatch(/ctx_docs/);
		v.handleInput("`");
		expect(screen()).toMatch(/○ Tools .*● MCP \(1\)/);
		expect(screen()).toMatch(/ctx_docs/);
		v.handleInput("`");

		// Sub-tab switches reset the selection to the first row. Move to hunk.
		for (let i = 0; i < 5; i++) v.handleInput("\x1b[B");
		expect(selected()).toContain(`→ ${icon("status.pending")}   ~ hunk`);
		v.handleInput("\x05"); // ctrl+e
		expect(host.getActive()).toContain("hunk");
		expect(selected()).toContain(`→ ${icon("status.pending")}   ${icon("status.ok")} hunk`);
		expect(selected()).toMatch(/deferrable enabled/);
		v.handleInput("\x06"); // ctrl+f
		expect(host.getActive()).not.toContain("hunk");
		expect(selected()).toContain(`→ ${icon("status.pending")}   ~ hunk`);
		v.handleInput("\x04"); // ctrl+d
		expect(selected()).toContain(`→ ${icon("status.pending")}   # hunk`);
		expect(screen()).toContain("hunk disabled — blocked.");
		const savedMode = getIconMode();
		try {
			for (const mode of ["nerd", "unicode", "ascii"] as const) {
				setIconMode(mode);
				expect(selected()).toContain(icon("status.pending"));
			}
		} finally {
			setIconMode(savedMode);
		}

		// Plain letters are not shortcuts and do not type; `/` opens the shared search line.
		v.handleInput("d");
		expect(screen()).toMatch(/Search: \/ to search/);
		v.handleInput("/");
		v.handleInput("d");
		expect(screen()).toMatch(/Search: d/);
	});
});

describe("picker input", () => {
	type View = {
		render(w: number): readonly string[];
		handleInput(d: string): void;
		invalidate(): void;
	};

	async function openView() {
		await pixRuntime().flush();
		rmSync(join(tmpAgentDir, "pix.json"), { force: true });
		await pixRuntime().reload();
		const host = makeHost(["read", "fetch", "ls", "ctx_docs"], [], ["ctx_docs"]);
		registerToolbox(host.pi);
		await host.emit("session_start", {}, {});
		let view: View | undefined;
		let closed = 0;
		const plain = (_c: string, s: string) => s;
		await host.open({
			ui: {
				async custom(build: (...a: unknown[]) => View) {
					view = build(
						{ terminal: { rows: 40 }, requestRender() {} },
						{ fg: plain, bg: plain, bold: (s: string) => s },
						new KeybindingsManager(TUI_KEYBINDINGS),
						() => closed++,
					);
					return null;
				},
			},
		});
		const v = view as View;
		return {
			host,
			v,
			press: (...keys: string[]) => {
				for (const key of keys) v.handleInput(key);
			},
			screen: () => v.render(100).join("\n"),
			selected: () => v.render(100).find((l) => l.includes("→")) ?? "",
			closed: () => closed,
		};
	}

	test("space and enter cycle the selected tool", async () => {
		const { host, press, screen } = await openView();
		press("\x1b[B", " ");
		expect(host.getActive()).not.toContain("fetch");
		expect(screen()).toContain("fetch disabled — blocked.");
		press("\r");
		expect(host.getActive()).toContain("fetch");
		expect(screen()).toContain("fetch enabled — now in the prompt.");
	});

	test("arrows move while typing; esc clears a kept query, then closes", async () => {
		const { v, press, screen, selected, closed } = await openView();
		press("/", "s", "\r", "\x1b");
		expect(closed()).toBe(0);
		expect(screen()).toContain("Search: / to search");
		press("/");
		const before = selected();
		press("\x1b[B");
		expect(selected()).not.toBe(before);
		press("\x1b");
		v.invalidate();
		press("\x1b");
		expect(closed()).toBe(1);
	});

	test("a sub-tab switch keeps the query and drops the status line", async () => {
		const { press, screen } = await openView();
		press("\x1b[B", " ", "/", "c", "\r", "`");
		expect(screen()).toMatch(/Search: c/);
		expect(screen()).toContain("ctx_docs");
		expect(screen()).not.toContain("disabled — blocked.");
	});
});

// ─── Persistence: disabledTools ─────────────────────────────────────────────

describe("pix.json toolbox persistence", () => {
	const statePath = () => join(tmpAgentDir, "pix.json");
	const clear = async () => {
		await pixRuntime().flush();
		rmSync(statePath(), { force: true });
		await pixRuntime().reload();
	};

	async function bootWith(tools: string[]) {
		const host = makeHost(tools);
		registerToolbox(host.pi);
		await host.emit("session_start", {}, {});
		return host;
	}

	test("first run activates every tool and writes no file", async () => {
		await clear();
		const host = await bootWith(["read", "ls", "fetch"]);
		expect(host.getActive()).toEqual(["read", "ls", "fetch"]);
		expect(existsSync(statePath())).toBe(false);
	});

	test("disable saves only the disabled tool; a tool installed later is active", async () => {
		await clear();
		const first = await bootWith(["read", "ls", "fetch"]);
		await first.set("disabled", "ls");
		await pixRuntime().flush();
		expect(JSON.parse(readFileSync(statePath(), "utf-8")).toolbox).toMatchObject({
			disabledTools: ["ls"],
		});

		const next = await bootWith(["read", "ls", "fetch", "newtool"]);
		expect(next.getActive()).toEqual(["read", "fetch", "newtool"]);
	});

	test("legacy enabledTools file migrates to disabledTools", async () => {
		await clear();
		writeFileSync(
			statePath(),
			JSON.stringify({ $version: 1, toolbox: { enabledTools: ["read", "ls"] } }),
		);
		await pixRuntime().reload();
		const host = await bootWith(["read", "ls", "fetch"]);
		expect(host.getActive()).toEqual(["read", "ls"]);
		await pixRuntime().flush();
		expect(JSON.parse(readFileSync(statePath(), "utf-8")).toolbox).toMatchObject({
			disabledTools: ["fetch"],
		});
	});

	test("always-on tools cannot be stored as disabled", () => {
		expect(disabledFromState({ disabledTools: ["bash", "codemode", "grep"] }, [])).toEqual([
			"grep",
		]);
		expect(disabledFromState({ enabledTools: [] }, ["read", "tool_search", "find"])).toEqual([
			"find",
		]);
		expect(disabledFromState({}, ["ls"])).toBeUndefined();
	});

	test("saved MCP names migrate to codemode identifiers", () => {
		const state = {
			disabledTools: ["mcp__my-srv__a-b", "web-search"],
			loadedTools: ["mcp__x__y.z"],
		};
		expect(disabledFromState(state, [])).toEqual(["mcp__my_srv__a_b", "web-search"]);
		expect(loadedFromState(state)).toEqual(["mcp__x__y_z"]);
	});

	test("saved MCP names find their hash-suffixed codemode name", () => {
		// Literal values come from pix-mcp codemodeToolName. Its tests pin the same values.
		const long = `mcp__srv__${"x".repeat(70)}`;
		const collided = "mcp__a_b__c_695274f6";
		const capped = `mcp__srv__${"x".repeat(45)}_fe6c03e8`;
		const state = { disabledTools: ["mcp__a-b__c"], loadedTools: [long] };
		expect(disabledFromState(state, [collided, capped])).toEqual([collided]);
		expect(loadedFromState(state, [collided, capped])).toEqual([capped]);
		// A server name with `__`: every split is tried, only the known name matches.
		const dunder = "mcp__a__b__c_a92700ce";
		expect(disabledFromState({ disabledTools: ["mcp__a__b__c"] }, [dunder])).toEqual([dunder]);
		// Unknown everywhere: keep the plain sanitized name.
		expect(loadedFromState({ loadedTools: ["mcp__q__r-s"] }, [dunder])).toEqual(["mcp__q__r_s"]);
	});
});
