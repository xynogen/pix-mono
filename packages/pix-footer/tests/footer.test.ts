import { describe, expect, jest, spyOn, test } from "bun:test";
import { stripVTControlCharacters } from "node:util";
import { icon } from "@xynogen/pix-pretty/icon-catalog";
import * as os from "@xynogen/pix-runtime/os";
import { prettySection } from "@xynogen/pix-runtime/sections";
import * as sysstat from "@xynogen/pix-runtime/sysstat";
import { roleTheme, withUiFixture } from "../../../scripts/ui-capture.ts";
import registerFooter from "../src/footer.ts";
import { computeSessionTotals, computeTps } from "../src/lib.ts";
import { compactStatus, renderSystem, renderThinkingLevel, renderTokens } from "../src/render.ts";

const theme = {
	fg: (_color: string, text: string) => text,
	getThinkingBorderColor: (level: string) => (text: string) => `<${level}>${text}</${level}>`,
};

describe("renderThinkingLevel", () => {
	test("uses the host theme's canonical thinking-level renderer", () => {
		expect(renderThinkingLevel(theme, "high", "high")).toBe("<high>high</high>");
		expect(renderThinkingLevel(theme, "xhigh", "xhigh")).toBe("<xhigh>xhigh</xhigh>");
		expect(renderThinkingLevel(theme, "max", "max")).toBe("<max>max</max>");
	});

	test("renders unknown levels as a secondary model value", () => {
		const calls: string[] = [];
		const recordingTheme = {
			fg: (color: string, text: string) => {
				calls.push(color);
				return text;
			},
			getThinkingBorderColor: theme.getThinkingBorderColor,
		};
		expect(renderThinkingLevel(recordingTheme, "future", "future")).toBe("future");
		expect(calls).toEqual(["dim"]);
	});
});

describe("compactStatus", () => {
	test("compacts current pi-lens active server lists to a count", () => {
		expect(compactStatus("pi-lens-lsp", "LSP Active: json, yaml, typescript", theme)).toBe(
			`${icon("lsp")}  3`,
		);
	});

	test("preserves active and failed counts without listing server names", () => {
		expect(compactStatus("pi-lens-lsp", "LSP Active: json, yaml · LSP Failed: eslint", theme)).toBe(
			`${icon("lsp")}  2 !1`,
		);
	});

	test("keeps compatibility with the older parenthesized count", () => {
		expect(compactStatus("pi-lens-lsp", "LSP Active (4)", theme)).toBe(`${icon("lsp")}  4`);
	});
});

describe("computeTps", () => {
	test("suppresses the sub-second reasoning-lump spike", () => {
		// 800 output tokens landing at 0.1s would read 8000 t/s without the floor.
		expect(computeTps(800, 0.1)).toBeNull();
	});

	test("returns a plausible rate once the window is a real second", () => {
		// Same 800 tokens over 8s = 100 t/s, a normal decode rate.
		expect(computeTps(800, 8)).toBe(100);
	});

	test("null when there is no output", () => {
		expect(computeTps(0, 5)).toBeNull();
	});
});

describe("cost marker", () => {
	const msg = (total: number, totalFromProvider?: boolean) => ({
		type: "message",
		message: {
			role: "assistant",
			usage: { input: 1, output: 1, cacheRead: 0, cost: { total, totalFromProvider } },
		},
	});
	const theme = { fg: (_role: string, text: string) => text } as never;
	const parts = { ...prettySection.defaults.footer, tokens: false, cost: true };
	const cost = (...entries: unknown[]) =>
		renderTokens(computeSessionTotals(entries), theme, false, parts);

	test("sums per-response USD costs with $ for billed totals and $~ for estimates", () => {
		expect(cost(msg(0.1, true), msg(0, false))).toBe("$0.100");
		expect(cost(msg(0.1, true), msg(0.2))).toBe("$~0.300");
	});
	test("estimates zero-cost responses using each model rate and cache rates", () => {
		const entries = ["a", "b"].map((model) => ({
			type: "message",
			message: {
				role: "assistant",
				provider: "fixture",
				model,
				usage: {
					input: 1_000_000,
					output: 100_000,
					cacheRead: 500_000,
					cacheWrite: 100_000,
					cost: { total: 0 },
				},
			},
		}));
		const resolve = (_provider: string, id: string) => ({
			id,
			cost: {
				input: id === "a" ? 2 : 4,
				output: 10,
				cache_read: 0.2,
				cache_write: 3,
			},
		});
		const totals = computeSessionTotals(entries, resolve);
		expect(totals.cost).toBeCloseTo(8.8);
		expect(renderTokens(totals, theme, false, parts)).toBe("$~8.800");
		entries[0]!.message.usage.cost.total = 0.5;
		expect(computeSessionTotals(entries, resolve).cost).toBeCloseTo(5.9);
	});
	test("counts Pi appendUsage entries (sub-agent spend) and ignores other entry types", () => {
		const usage = (total: number) => ({
			type: "usage",
			kind: "subagent",
			provider: "p",
			model: "m",
			usage: { input: 5, output: 7, cacheRead: 0, cost: { total, totalFromProvider: true } },
		});
		const totals = computeSessionTotals([msg(0.1, true), usage(0.25), { type: "custom" }]);
		expect(totals.input).toBe(6);
		expect(totals.output).toBe(8);
		expect(totals.cost).toBeCloseTo(0.35);
		expect(totals.billed).toBe(true);
	});
});

test("system readings use three dotted-separated groups with distinct temperatures", () => {
	const tagged = {
		...theme,
		fg: (role: string, text: string) => `<${role}>${text}</${role}>`,
	};
	for (const [ram, role] of [
		[79, "dim"],
		[80, "warning"],
		[89, "warning"],
		[90, "error"],
	] as const) {
		expect(renderSystem({ ram }, tagged)).toEndWith(`<${role}>${ram}%</${role}>`);
	}
	expect(renderSystem({ cpu: 12, cpuTemp: 56, gpu: 95, gpuTemp: 80, ram: 93 }, tagged)).toBe(
		`<muted>${icon("sys.cpu")} </muted><dim>12%</dim> <dim>56°C</dim>` +
			`<muted> ⋮ </muted><muted>${icon("sys.gpu")} </muted><error>95%</error> <warning>80°C</warning>` +
			`<muted> ⋮ </muted><muted>${icon("sys.ram")} </muted><error>93%</error>`,
	);
	expect(renderSystem({}, theme)).toBe(
		`${icon("sys.cpu")} — — ⋮ ${icon("sys.gpu")} — — ⋮ ${icon("sys.ram")} —`,
	);
	expect(renderSystem({ cpu: 11, gpuTemp: 49, ram: 24 }, theme)).toBe(
		`${icon("sys.cpu")} 11% — ⋮ ${icon("sys.gpu")} — 49°C ⋮ ${icon("sys.ram")} 24%`,
	);
});

test("footer lifecycle: hook order, repaint triggers, session restart and timer cleanup", async () => {
	const fixture = await withUiFixture();
	jest.useFakeTimers();
	let status = "## main\n";
	const git = spyOn(os, "runGit").mockImplementation(async () => status);
	const stats = spyOn(sysstat, "readSystemStats").mockRejectedValue(new Error("no sensors"));
	const hooks = new Map<string, (event: unknown, ctx?: unknown) => unknown>();
	let footer!: { render(width: number): readonly string[]; dispose(): void };
	let paints = 0;
	let output = 10;
	const ctx = {
		cwd: "/fixture/project",
		sessionManager: {
			getBranch: () => [
				{ type: "usage", usage: { input: 5, output, cacheRead: 0, cost: { total: 0 } } },
			],
		},
		ui: {
			setFooter: (factory: (tui: unknown, theme: unknown, data: unknown) => typeof footer) => {
				footer = factory({ requestRender: () => paints++ }, roleTheme(), {
					getGitBranch: () => "main",
					getExtensionStatuses: () => new Map(),
					onBranchChange: () => () => {},
				});
			},
		},
	};
	const emit = async (name: string, event: unknown = {}) => hooks.get(name)?.(event, ctx);
	const row = () => stripVTControlCharacters(footer.render(400)[0] ?? "");
	try {
		registerFooter({
			on: (name: string, hook: (event: unknown, ctx?: unknown) => unknown) => hooks.set(name, hook),
		} as never);
		expect([...hooks.keys()]).toEqual([
			"message_start",
			"message_update",
			"message_end",
			"agent_end",
			"tool_execution_end",
			"session_tree",
			"session_start",
			"session_shutdown",
		]);
		await emit("session_start");
		await emit("session_start");
		expect(jest.getTimerCount()).toBe(1);
		await emit("tool_execution_end");

		let before = paints;
		await emit("tool_execution_end");
		expect(paints).toBe(before);
		status = "## main\n?? new\n";
		await emit("tool_execution_end");
		expect(paints).toBe(before + 1);
		expect(row()).toContain("main* │ ?1");
		expect(row()).toContain("— —");

		output = 4321;
		before = paints;
		await emit("session_tree");
		expect(paints).toBe(before + 1);

		await emit("message_start", { message: { role: "user", id: "u" } });
		expect(jest.getTimerCount()).toBe(1);
		await emit("message_start", { message: { role: "assistant", id: "a" } });
		expect(row()).toContain("4.3K");
		// A replaced session starts without the old speed figures or stream timer.
		jest.advanceTimersByTime(1_500);
		await emit("message_end", {
			message: {
				role: "assistant",
				id: "a",
				usage: { input: 1, output: 90, cacheRead: 0, cost: { total: 0 } },
			},
		});
		await emit("message_start", { message: { role: "assistant", id: "b" } });
		expect(row()).toContain("t/s");
		await emit("session_start");
		expect(row()).not.toContain("t/s");
		expect(jest.getTimerCount()).toBe(1);
		await emit("agent_end");
		expect(jest.getTimerCount()).toBe(2);
		await emit("session_shutdown");
		expect(jest.getTimerCount()).toBe(0);
	} finally {
		footer?.dispose();
		await emit("session_shutdown");
		jest.useRealTimers();
		git.mockRestore();
		stats.mockRestore();
		await fixture.restore();
	}
});
