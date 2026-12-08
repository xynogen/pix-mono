import { expect, jest, mock, spyOn, test } from "bun:test";
import { createEventBus, type ExtensionAPI } from "@earendil-works/pi-coding-agent";
import type { OverlayUI } from "@xynogen/pix-pretty/gate-overlay";
import { capturePi, makeRenderCtx } from "@xynogen/pix-pretty/test-utils";
import type { ToolResultLike } from "@xynogen/pix-pretty/types";
import * as platform from "@xynogen/pix-runtime/platform";
import { collapseSection } from "@xynogen/pix-runtime/sections";
import { captureRows, roleTheme, withUiFixture } from "../../../scripts/ui-capture.ts";

const actual = await import("../src/lib.ts");
const exec = await import("@xynogen/pix-runtime/exec");
const config = await import("@xynogen/pix-pretty/config");
// ponytail: two preview rows exercise overflow without repeating the default 80-row limit.
mock.module("@xynogen/pix-pretty/config", () => ({ ...config, MAX_PREVIEW_LINES: 2 }));
const spawnGuard = mock(() => {
	throw new Error("Capture must not start a process");
});
mock.module("@xynogen/pix-runtime/exec", () => ({
	...exec,
	spawnBinary: spawnGuard,
	runBinary: spawnGuard,
	runBinarySync: spawnGuard,
}));
let cached = false;
const runner = mock(async () => ({ stdout: "done", stderr: "", code: 0 }));
const validator = mock(async () => ({ stdout: "", stderr: "", code: 0 }));
mock.module("../src/lib.ts", () => ({
	...actual,
	hasValidTicket: async () => cached,
	runWithSudo: runner,
	validateSudoPassword: validator,
}));
const { default: register } = await import("../src/index.ts");
const theme = roleTheme();

function host() {
	const { pi, tool } = capturePi();
	const os = spyOn(platform, "currentPlatform").mockReturnValue(
		platform.hostPlatform({ platform: "linux" }),
	);
	try {
		register({ ...pi, events: createEventBus() } as unknown as ExtensionAPI);
	} finally {
		os.mockRestore();
	}
	return tool;
}

test("defers command highlighting while arguments stream", async () => {
	const tool = host();
	let invalidations = 0;
	const ctx = {
		...makeRenderCtx({ invalidate: () => invalidations++ }),
		executionStarted: false,
	};
	for (const command of ["echo", "echo hello"]) {
		const component = tool.renderCall?.({ command }, theme, ctx);
		const rows = component?.render(80);
		await Promise.resolve();
		expect(component?.render(80)).toEqual(rows);
		expect(invalidations).toBe(0);
	}
	ctx.executionStarted = true;
	const command = "echo hello";
	tool.renderCall?.({ command }, theme, ctx);
	await Promise.resolve();
	expect(invalidations).toBe(1);
});

test("sudo self-shell calls and all result states", async () => {
	const fixture = await withUiFixture();
	try {
		const tool = host();
		expect(tool.renderShell).toBe("self");
		const captures: Record<string, string[]> = {};
		const rows = (
			component: { render(width: number): readonly string[] } | undefined,
			width = 80,
		) => {
			if (!component) throw new Error("Missing sudo renderer");
			return captureRows(component, { width, surface: "host-self" });
		};
		const call = async (command: string, width = 80, expanded = false) => {
			fixture.setWidth(width);
			let invalidated!: () => void;
			const ready = new Promise<void>((resolve) => {
				invalidated = resolve;
			});
			const component = tool.renderCall?.(
				{ command },
				theme,
				makeRenderCtx({ expanded, invalidate: invalidated }),
			);
			await ready;
			return rows(component, width);
		};
		captures.call = await call("printf 'fixture'");
		const long =
			"printf 'a quoted fixture value that stays intact across command wrapping' && printf 'done'";
		captures.wrap80 = await call(long);
		captures.wrap120 = await call(long, 120);
		captures.multiline = await call("printf 'first'\nprintf 'second'");
		captures.hiddenCall = rows(
			tool.renderCall?.({ command: "id" }, theme, makeRenderCtx({ state: { collapsed: true } })),
		);
		captures.expandedCall = await call("id", 80, true);
		const result = (outcome: string, extra = {}, text = outcome): ToolResultLike => ({
			content: [{ type: "text", text }],
			details: { _type: "sudoResult", command: "printf fixture", outcome, ...extra },
		});
		const render = (
			value: ToolResultLike,
			expanded = false,
			isPartial = false,
			collapsed = false,
			isError = false,
		) =>
			rows(
				tool.renderResult?.(
					value,
					{ isPartial },
					theme,
					makeRenderCtx({ expanded, isError, state: { collapsed } }),
				),
			);
		const output = result("success", { exitCode: 0, lineCount: 3, _render: "first\n\nlast" });
		captures.success = render(result("success", { exitCode: 0, _render: "done" }));
		captures.preview = render(output);
		captures.error = render(
			result("error", { exitCode: 1, errorKind: "exit-code", _render: "failed" }),
			false,
			false,
			false,
			true,
		);
		captures.partial = render(output, false, true);
		captures.expanded = render(output, true);
		captures.empty = render(result("success", { exitCode: 0 }));
		for (const outcome of ["awaiting-approval", "running", "denied", "timed-out", "cancelled"])
			captures[outcome] = render(result(outcome));
		captures.authentication = render(
			result("error", { errorKind: "authentication" }, "Authentication failed"),
			false,
			false,
			false,
			true,
		);
		captures.generic = render({ content: [{ type: "text", text: "done" }], details: undefined });
		captures.genericError = render(
			{ content: [{ type: "text", text: "failed" }], details: undefined },
			false,
			false,
			false,
			true,
		);
		await fixture.runtime.update(collapseSection, (current) => ({
			...current,
			enabled: true,
			tools: {},
		}));
		captures.collapsed = render(output, false, false, true);
		captures.collapsedError = render(result("denied"), false, false, true);
		captures.reopened = render(output, true, false, true);
		expect(captures.success?.at(-1)).toBe(`<success>${"─".repeat(80)}</success>`);
		expect(captures.error?.at(-1)).toBe(`<error>${"─".repeat(80)}</error>`);
		// ponytail: one JSON row array per state keeps the capture small without changing any row bytes.
		expect(
			Object.entries(captures)
				.map(([name, rows]) => `${name}: ${JSON.stringify(rows)}`)
				.join("\n"),
		).toMatchSnapshot();
		expect(spawnGuard).not.toHaveBeenCalled();
	} finally {
		await fixture.restore();
	}
});

test("sudo package approval components with masked input and cached ticket", async () => {
	const fixture = await withUiFixture();
	jest.useFakeTimers();
	const captures: Record<string, string[]> = {};
	const credential = "fable";
	let captureError: unknown;
	try {
		for (const mode of ["reason", "fallback", "cached"] as const) {
			cached = mode === "cached";
			const tool = host();
			const custom: OverlayUI["custom"] = async (factory, options) => {
				let finish!: (value: unknown) => void;
				const done = new Promise<unknown>((resolve) => {
					finish = resolve;
				});
				const component = factory(
					{ requestRender() {}, terminal: { rows: 24 } },
					theme,
					undefined,
					finish,
				);
				try {
					expect(options?.overlay).toBe(true);
					captures[mode] = captureRows(component, { width: 80, surface: "component" });
					if (mode === "reason") {
						component.handleInput("\r");
						component.handleInput(credential);
						captures.masked = captureRows(component, { width: 80, surface: "component" });
					}
				} catch (error) {
					// showOverlay does not forward a rejected custom promise. Report capture errors after denial.
					captureError = error;
				} finally {
					component.handleInput("\x1b");
					await done;
				}
				return (await done) as never;
			};
			const execute = tool.execute as (...args: unknown[]) => Promise<ToolResultLike>;
			const result = await execute(
				"fixture",
				{
					command: "id",
					...(mode === "fallback" ? {} : { reason: "Inspect the fixture identity" }),
				},
				undefined,
				undefined,
				{ hasUI: true, ui: { custom, theme, notify() {} } },
			);
			if (captureError) throw captureError;
			expect(result.details).toMatchObject({ outcome: "denied" });
		}
		expect(JSON.stringify(captures)).not.toContain(credential);
		expect(runner).not.toHaveBeenCalled();
		expect(validator).not.toHaveBeenCalled();
		expect(spawnGuard).not.toHaveBeenCalled();
		// ponytail: one JSON row array per state keeps the capture small without changing any row bytes.
		expect(
			Object.entries(captures)
				.map(([name, rows]) => `${name}: ${JSON.stringify(rows)}`)
				.join("\n"),
		).toMatchSnapshot();
	} finally {
		cached = false;
		jest.useRealTimers();
		await fixture.restore();
	}
});

test("root file actions are exposed in the schema and render their operation", () => {
	const tool = host();
	const schema = tool.parameters as { properties: Record<string, unknown> };
	expect(Object.keys(schema.properties)).toEqual(
		expect.arrayContaining(["action", "path", "content", "offset", "limit", "edits"]),
	);
	const rows = tool
		.renderCall?.({ action: "edit", path: "/etc/hosts", reason: "fix" }, theme, makeRenderCtx())
		.render(80);
	expect(rows?.join("\n")).toContain("edit /etc/hosts");
});

test("root file read draws a numbered file body, not command output", async () => {
	const tool = host();
	let invalidated!: () => void;
	const ready = new Promise<void>((resolve) => {
		invalidated = resolve;
	});
	const ctx = makeRenderCtx({ expanded: true, invalidate: invalidated });
	const result: ToolResultLike = {
		content: [{ type: "text", text: "1#AAA|alpha\n2#BBB|beta" }],
		details: {
			_type: "sudoResult",
			command: "read /etc/x",
			outcome: "success",
			view: { action: "read", path: "/etc/x", content: "alpha\nbeta", offset: 1, lineCount: 2 },
		},
	};
	const first = tool.renderResult?.(result, { isPartial: false }, theme, ctx);
	await ready;
	const rows = tool.renderResult?.(result, { isPartial: false }, theme, ctx)?.render(80) ?? [];
	const out = rows.join("\n");
	expect(out).toContain("alpha");
	expect(out).toContain("beta");
	expect(out).not.toContain("exit 0");
	expect(first).toBeDefined();
});
