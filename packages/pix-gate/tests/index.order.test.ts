/**
 * Characterisation of the gate's check order. Commands are only passed to the
 * `tool_call` handlers with a mocked context; nothing is ever executed.
 */
import { afterEach, describe, expect, spyOn, test } from "bun:test";
import { createEventBus } from "@earendil-works/pi-coding-agent";
import { icon } from "@xynogen/pix-pretty/icon-catalog";
import { setUnattendedMode, type UnattendedMode } from "@xynogen/pix-runtime";
import { pixRuntime } from "@xynogen/pix-runtime/config";
import { PATH_ACCESS, type PathRequest } from "@xynogen/pix-runtime/path-access";
import { gateSection } from "@xynogen/pix-runtime/sections";
import registerGate from "../src/index.ts";

type Result = { block?: boolean; reason?: string } | undefined;
type Handler = (event: unknown, ctx: unknown) => Promise<Result>;

interface Options {
	tools?: string[];
	toolsThrow?: boolean;
	mode?: UnattendedMode;
	hasUI?: boolean;
	dialog?: "approved" | "denied" | "timeout";
	/** `ctx.signal`: cancelling the tool call closes the dialog. */
	signal?: AbortSignal;
}

function setup(opts: Options = {}) {
	const handlers: Handler[] = [];
	const events = createEventBus();
	const seen = { dialogs: 0, notes: [] as [string, string][] };
	registerGate({
		events,
		registerCommand() {},
		getAllTools: () => {
			if (opts.toolsThrow) throw new Error("not ready");
			return (opts.tools ?? []).map((name) => ({ name }));
		},
		on(event: string, handler: Handler) {
			if (event === "tool_call") handlers.push(handler);
		},
	} as never);
	if (opts.mode) setUnattendedMode(events, opts.mode);
	const ctx = {
		hasUI: opts.hasUI ?? true,
		signal: opts.signal,
		ui: {
			custom: async () => {
				seen.dialogs++;
				return { action: opts.dialog ?? "denied" };
			},
			notify: (message: string, kind: string) => seen.notes.push([message, kind]),
			theme: { fg: (color: string, text: string) => `<${color}>${text}` },
		},
	};
	const call = async (toolName: string, input: Record<string, unknown>): Promise<Result> => {
		let result: Result;
		for (const handler of handlers) {
			const r = await handler({ toolName, input }, ctx);
			if (r?.block) return r;
			result = r;
		}
		return result;
	};
	const access = (paths: string[], op: "read" | "write", signal?: AbortSignal) => {
		// SAFETY: the gate reads only `hasUI` and `ui` from this mocked context.
		const request = { paths, op, context: ctx, signal } as unknown as PathRequest;
		events.emit(PATH_ACCESS, request);
		return request.decision;
	};
	return { seen, call, access, shell: (command: string) => call("bash", { command }) };
}

const blocked = (reason: string) => ({ block: true, reason });

describe("registration order", () => {
	test("trust, unattended, path bus, then the two tool_call gates", () => {
		const order: string[] = [];
		const events = createEventBus();
		registerGate({
			events: {
				emit: events.emit,
				on: (name: string, fn: (data: unknown) => void) => {
					order.push(`events:${name}`);
					return events.on(name, fn);
				},
			},
			registerCommand: (name: string) => order.push(`command:${name}`),
			on: (name: string) => order.push(name),
		} as never);
		expect(order.filter((name) => name !== "events:pix:package-loaded")).toEqual([
			"project_trust",
			"session_start",
			"before_agent_start",
			"command:afk",
			"command:yolo",
			"command:nuclear",
			`events:${PATH_ACCESS}`,
			"tool_call",
			"tool_call",
		]);
	});
});

describe("PATH_ACCESS decisions", () => {
	test("each exit of the path gate", async () => {
		expect(await setup({ mode: "nuclear" }).access([".env"], "read")).toEqual({
			approved: true,
			reason: "Nuclear mode",
		});
		expect(await setup().access(["src/a.ts"], "read")).toEqual({
			approved: true,
			reason: "No protected path",
		});
		expect(await setup({ tools: ["read_env"], mode: "yolo" }).access([".env"], "read")).toEqual({
			approved: false,
			reason:
				"[PATH:BLOCK] .env file (live secrets) — .env. Use the read_env tool instead; it reveals only the variables the user approves.",
		});
		expect(await setup({ mode: "yolo" }).access([".env"], "read")).toEqual({
			approved: true,
			reason: "Auto-approved",
		});
		expect(await setup({ mode: "afk" }).access([".npmrc"], "read")).toEqual({
			approved: true,
			reason: "Auto-approved",
		});
		expect(await setup({ mode: "afk", hasUI: false }).access([".env"], "read")).toEqual({
			approved: false,
			reason: "[AFK][PATH:BLOCK] .env file (live secrets)",
		});
		expect(await setup({ hasUI: false }).access([".npmrc"], "read")).toEqual({
			approved: false,
			reason: "[PATH:WARN] .npmrc (may contain auth tokens) (no UI)",
		});
		expect(await setup().access([".env"], "read")).toEqual({
			approved: false,
			reason: "[PATH] Blocked by user: .env file (live secrets)",
		});
		expect(await setup({ dialog: "timeout" }).access([".env"], "read")).toEqual({
			approved: false,
			reason: "[PATH] Timed out: .env file (live secrets)",
		});
		expect(await setup({ dialog: "approved" }).access([".env"], "read")).toEqual({
			approved: true,
			reason: "Approved",
		});
	});

	test("the highest severity among the targets wins", async () => {
		expect(await setup({ hasUI: false }).access([".npmrc", ".env"], "read")).toEqual({
			approved: false,
			reason: "[PATH:BLOCK] .env file (live secrets) (no UI)",
		});
	});

	test("the caller signal reaches the dialog", async () => {
		const gate = setup({ dialog: "approved" });
		expect(await gate.access([".env"], "read", AbortSignal.abort())).toEqual({
			approved: false,
			reason: "[PATH] Blocked by user: .env file (live secrets)",
		});
		expect(gate.seen.dialogs).toBe(0);
	});

	test("info notifies and passes, without UI too", async () => {
		const gate = setup({ hasUI: false, mode: "afk" });
		expect(await gate.access(["node_modules/a.js"], "write")).toEqual({
			approved: true,
			reason: "node_modules",
		});
		expect(gate.seen.notes).toEqual([
			[`${icon("status.active")} node_modules: node_modules/a.js`, "info"],
		]);
	});
});

describe("file tool exits", () => {
	test("info notifies and passes; approval passes", async () => {
		const gate = setup({ dialog: "approved" });
		expect(await gate.call("write", { path: "node_modules/a.js" })).toBeUndefined();
		expect(gate.seen.notes.map(([, kind]) => kind)).toEqual(["info"]);
		expect(await gate.call("read", { file_path: ".env" })).toBeUndefined();
		expect(gate.seen.dialogs).toBe(1);
	});

	test("a throwing tool registry means not registered", async () => {
		const gate = setup({ toolsThrow: true });
		expect(await gate.call("read", { path: ".env" })).toEqual(
			blocked("[PATH] Blocked by user: .env file (live secrets)"),
		);
		expect(await gate.shell("sudo id")).toEqual(blocked("[DANGEROUS] Blocked by user"));
	});
});

describe("several protected paths in one call", () => {
	test("each path needs its own approval", async () => {
		const gate = setup({ dialog: "approved" });
		expect(await gate.call("read", { paths: ["id_rsa", ".npmrc", "a.ts"] })).toBeUndefined();
		expect(gate.seen.dialogs).toBe(2);
	});

	test("one denial blocks the call", async () => {
		const gate = setup();
		expect((await gate.call("read", { paths: ["id_rsa", ".npmrc"] }))?.block).toBe(true);
		expect(gate.seen.dialogs).toBe(1);
	});

	test("a dedicated-tool path redirects even when it is not the first hit", async () => {
		const gate = setup({ tools: ["read_env"], dialog: "approved" });
		const result = await gate.call("read", { paths: ["id_rsa", ".env"] });
		expect(result?.reason).toContain("Use the read_env tool");
		expect(gate.seen.dialogs).toBe(0);
	});

	test("a directory tool asks once for one path", async () => {
		const gate = setup({ dialog: "approved" });
		expect(await gate.call("grep", { path: "~/.ssh/config" })).toBeUndefined();
		expect(gate.seen.dialogs).toBe(1);
	});
});

describe("shell check order", () => {
	const sudoReason =
		"DANGEROUS — use the sudo_run tool instead of sudo in bash (it handles auth securely). For a root-owned local file use sudo_run read/write/edit (hashline or oldText/newText) instead of crafting sed/tee.";
	const sshReason =
		"DANGEROUS — use the ssh_run tool instead of ssh in bash (it handles auth securely). For remote files use ssh_run read/write/edit, adding sudo:true for root-owned ones, instead of crafting sed/tee.";
	const tools = ["ssh_run", "sudo_run"];

	test("ungated tools and blank commands pass", async () => {
		const gate = setup({ hasUI: false, tools });
		expect(await gate.call("python_run", { command: "rm -rf /" })).toBeUndefined();
		expect(await gate.shell("   ")).toBeUndefined();
		expect(await gate.call("proc", {})).toBeUndefined();
		expect(gate.seen).toEqual({ dialogs: 0, notes: [] });
	});

	test("auth redirects: sudo before ssh, never lifted by YOLO, AFK has its own reason", async () => {
		for (const mode of ["off", "yolo"] as const) {
			const gate = setup({ mode, tools, dialog: "approved" });
			expect(await gate.shell("sudo id")).toEqual(blocked(sudoReason));
			expect(await gate.shell("ssh host uptime")).toEqual(blocked(sshReason));
			expect(await gate.shell("ssh host uptime && sudo id")).toEqual(blocked(sudoReason));
			expect(gate.seen).toEqual({ dialogs: 0, notes: [] });
		}
		const afk = setup({ mode: "afk", tools });
		expect(await afk.shell("sudo id")).toEqual(blocked("[AFK] sudo is denied while user is away."));
		expect(await afk.shell("ssh host")).toEqual(blocked("[AFK] ssh is denied while user is away."));
	});

	test("a path redirect comes before the auth redirect", async () => {
		const gate = setup({ tools: ["sudo_run", "read_env"] });
		expect((await gate.shell("sudo cat .env"))?.reason).toContain("Use the read_env tool");
	});

	test("info paths notify before a later redirect", async () => {
		const gate = setup({ tools });
		expect(await gate.shell("echo x > ./node_modules/a; sudo id")).toEqual(blocked(sudoReason));
		expect(gate.seen.notes).toEqual([
			[`${icon("status.active")} node_modules: ./node_modules/a`, "info"],
		]);
	});

	test("circuit breaker prompts under YOLO with a notice, and under AFK without one", async () => {
		const notice = [
			`${icon("status.blocked")} <error>CIRCUIT BREAKER — refused even under YOLO; confirm manually`,
			"error",
		];
		for (const [tool, command] of [
			["bash", "rm -rf /"],
			["powershell", String.raw`Remove-Item -Recurse C:\ `],
		] as const) {
			const yolo = setup({ mode: "yolo", dialog: "approved" });
			expect(await yolo.call(tool, { command })).toBeUndefined();
			expect([yolo.seen.dialogs, yolo.seen.notes[0]]).toEqual([1, notice as [string, string]]);
		}
		const afk = setup({ mode: "afk" });
		expect((await afk.shell("rm -rf /"))?.reason).toBe("[CRITICAL] Blocked by user");
		expect(afk.seen.dialogs).toBe(1);
		expect(afk.seen.notes.map(([, kind]) => kind)).toEqual(["warning"]);
		const headless = setup({ mode: "yolo", hasUI: false });
		expect((await headless.shell("rm -rf /"))?.reason).toStartWith("[CRITICAL] recursive rm");
	});

	test("denied and timed out commands notify and block", async () => {
		const gate = setup();
		expect(await gate.shell("git push --force")).toEqual(blocked("[DANGEROUS] Blocked by user"));
		expect(gate.seen.notes).toEqual([
			[`${icon("status.warn")} Blocked by user: destructive git operation`, "warning"],
		]);
		expect(await setup({ dialog: "timeout" }).shell("git push --force")).toEqual(
			blocked("[DANGEROUS] Timed out"),
		);
	});

	test("approved commands pass and are coloured by tier", async () => {
		for (const [command, color, label] of [
			["rm -rf /usr", "error", "critical"],
			["cat .env", "error", "block"],
			["git push --force", "warning", "dangerous"],
			["cat .npmrc", "accent", "warn"],
			["git stash drop", "accent", "risky"],
		] as const) {
			const gate = setup({ dialog: "approved" });
			expect(await gate.shell(command)).toBeUndefined();
			expect(gate.seen.notes.at(-1)?.[0]).toEndWith(` <${color}>Approved ${label} command`);
			expect(gate.seen.notes.at(-1)?.[1]).toBe("info");
		}
	});

	test("a cancelled tool call never approves", async () => {
		const gate = setup({ dialog: "approved", signal: AbortSignal.abort() });
		expect((await gate.shell("git push --force"))?.block).toBe(true);
		expect((await gate.call("read", { path: ".npmrc" }))?.block).toBe(true);
		expect(gate.seen.dialogs).toBe(0);
	});

	test("equal tiers report the last concern", async () => {
		const gate = setup({ hasUI: false });
		expect((await gate.shell("cat .env ./id_rsa"))?.reason).toStartWith(
			"[BLOCK] SSH private key — ./id_rsa (no UI, auto-blocked).",
		);
	});

	test("the ssh config steer follows the AFK and no-UI reasons", async () => {
		const steer =
			' Use the ssh_run tool with action:"info" to read the effective SSH config instead of reading ~/.ssh/config in bash.';
		const headless = setup({ tools, hasUI: false });
		expect((await headless.shell("cat ~/.ssh/config"))?.reason).toEndWith(
			`Do not try to bypass the gate.${steer}`,
		);
		const afk = setup({ tools, mode: "afk" });
		expect(await afk.shell("cat ~/.ssh/config; rm -rf build")).toEqual(
			blocked(`[AFK][DANGEROUS] recursive remove${steer}`),
		);
		expect(await afk.shell("cat ~/.ssh/config")).toBeUndefined();
	});
});

describe("auto-approve", () => {
	let spy: { mockRestore(): void } | undefined;
	afterEach(() => spy?.mockRestore());

	/** In-memory gate config; never written to disk. */
	function autoApprove(...patterns: string[]): void {
		const runtime = pixRuntime();
		const real = runtime.get.bind(runtime);
		spy = spyOn(runtime, "get").mockImplementation(((section: typeof gateSection) =>
			section === gateSection
				? { guardrails: "on", autoApprove: patterns, extraRules: [] }
				: real(section)) as typeof runtime.get);
	}

	test("passes one simple matching command, with or without UI", async () => {
		autoApprove("^git ");
		for (const hasUI of [true, false]) {
			const gate = setup({ hasUI });
			expect(await gate.shell("git push --force")).toBeUndefined();
			expect(gate.seen).toEqual({ dialogs: 0, notes: [] });
		}
	});

	test("does not lift chains, the breaker, AFK deny or redirects", async () => {
		autoApprove("^git ", "^rm ", "^sudo ");
		expect((await setup({ hasUI: false }).shell("git push --force; ls"))?.block).toBe(true);
		expect((await setup({ hasUI: false }).shell("rm -rf /"))?.block).toBe(true);
		expect((await setup({ mode: "afk" }).shell("git push --force"))?.reason).toStartWith("[AFK]");
		expect((await setup({ tools: ["sudo_run"] }).shell("sudo id"))?.reason).toContain("sudo_run");
	});
});
