import { describe, expect, it, test } from "bun:test";
import { stripVTControlCharacters } from "node:util";
import { visibleWidth } from "@earendil-works/pi-tui";
import { icon } from "../src/icon-catalog.ts";
import { renderCollapsed } from "../src/render-row.ts";
import {
	collapseProgressFrames,
	fileChangeText,
	gatedBase,
	gatedCancellation,
	gatedCancelResult,
	gatedCommandMeta,
	gatedProgress,
	registerShellTool,
	type ShellToolOptions,
	safeOneLine,
} from "../src/shell-tool.ts";
import { capturePi, makeRenderCtx, makeTheme, makeToolContext } from "../src/test-utils.ts";
import type { ThemeLike, ToolResultLike } from "../src/types.ts";

describe("gated command helpers", () => {
	it("gatedCommandMeta: outcome first, then a mapped error, else exit/extras/lines", () => {
		const base = { command: "ls", outcome: "success" as const };
		expect(gatedCommandMeta({ ...base, outcome: "denied" }, {})).toBe("denied");
		expect(gatedCommandMeta({ ...base, outcome: "error", errorKind: "x" }, { x: "boom" })).toBe(
			"boom",
		);
		const meta = gatedCommandMeta({ ...base, exitCode: 0, lineCount: 1, truncated: true }, {}, [
			"key auth",
			false,
		]);
		expect(stripVTControlCharacters(meta)).toBe("exit 0 · key auth · 1 line · truncated");
	});

	it("gatedCancellation maps each overlay action to outcome, kind and message", () => {
		expect(gatedCancellation("timeout")).toMatchObject({
			outcome: "timed-out",
			cancellationKind: "timeout",
		});
		// The model must learn the usual cause and the next step, not just that it stopped.
		expect(gatedCancellation("timeout").text).toMatch(/AFK.*rerun/s);
		expect(gatedCancellation("denied")).toMatchObject({
			outcome: "denied",
			cancellationKind: "denied",
		});
		expect(gatedCancellation("cancelled")).toMatchObject({
			outcome: "cancelled",
			cancellationKind: "missing-password",
		});
	});

	it("gatedBase, gatedProgress and gatedCancelResult share one base", () => {
		expect(gatedBase({ command: "ls" }, "  ")).toEqual({ command: "ls" });
		const base = gatedBase({ command: "ls" }, " why ");
		expect(base).toEqual({ command: "ls", reason: "why" });
		const updates: unknown[] = [];
		gatedProgress((update) => updates.push(update), base, "running", "go");
		expect(updates).toEqual([
			{ content: [{ type: "text", text: "go" }], details: { ...base, outcome: "running" } },
		]);
		expect(gatedCancelResult(base, "denied")).toEqual({
			content: [{ type: "text", text: "Cancelled — Denied by user." }],
			details: { ...base, outcome: "denied", cancellationKind: "denied" },
		});
	});

	it("safeOneLine folds controls and whitespace", () => {
		expect(safeOneLine(" a\n\tb\u0007c  ")).toBe("a b c");
	});
});

const okFactory = () => ({
	execute: async () => ({ content: [{ type: "text" as const, text: "ok" }], details: undefined }),
});
const emptyFactory = () => ({ execute: async () => ({ content: [], details: undefined }) });
// Tag each fg() call so the rule's status color / hierarchy role is observable.
const keyedTheme: ThemeLike = {
	fg: (key: string, value: string) => `[${key}]${value}[/]`,
	bold: (value: string) => value,
};
// Deterministic summarizer: first line of the command.
const bashOpts: ShellToolOptions = {
	name: "bash",
	summarize: (command) => command.split(" && ")[0] ?? command,
	failurePattern: /command not found/,
};

describe("collapseProgressFrames", () => {
	it("keeps only the final frame of a CR-overwritten progress line", () => {
		expect(collapseProgressFrames("Progress: 10%\rProgress: 50%\rProgress: 100%")).toBe(
			"Progress: 100%",
		);
	});

	it("treats CRLF as a real newline, CR alone as overwrite", () => {
		expect(collapseProgressFrames("line one\r\nold\rnew")).toBe("line one\nnew");
	});

	it("strips cursor/erase control codes but keeps SGR color", () => {
		expect(collapseProgressFrames("\x1b[2K\x1b[31mred\x1b[0m")).toBe("\x1b[31mred\x1b[0m");
	});

	it("leaves plain multi-line output untouched", () => {
		expect(collapseProgressFrames("a\nb\nc")).toBe("a\nb\nc");
	});
});

describe("registerShellTool", () => {
	it.each(["bash", "powershell"])("defers %s highlighting while arguments stream", async (name) => {
		const { pi, tool } = capturePi();
		registerShellTool(pi, okFactory, makeToolContext(), { ...bashOpts, name });
		let invalidations = 0;
		const ctx = {
			...makeRenderCtx({ invalidate: () => invalidations++ }),
			executionStarted: false,
		};
		const theme = makeTheme({ tag: true });
		for (const command of ["echo", "echo hello"]) {
			const component = tool.renderCall?.({ command }, theme, ctx);
			expect(component?.getText()).toEndWith(command);
			await Promise.resolve();
			expect(invalidations).toBe(0);
		}
		ctx.executionStarted = true;
		tool.renderCall?.({ command: "echo hello" }, theme, ctx);
		await Promise.resolve();
		expect(invalidations).toBe(1);
	});
	it.each([
		"bash",
		"powershell",
	])("updates %s status before collapse and keeps it when expanded", (name) => {
		const { pi, tool } = capturePi();
		registerShellTool(pi, okFactory, makeToolContext(), { ...bashOpts, name });
		const render = (isPartial: boolean, isError: boolean, expanded = false) =>
			tool
				.renderCall?.({ command: "echo ok" }, keyedTheme, {
					...makeRenderCtx({ isError, expanded, state: { collapsed: false } }),
					isPartial,
				})
				?.render(120)
				.join("\n") ?? "";
		for (const expanded of [false, true]) {
			for (const [isPartial, isError, role, key] of [
				[true, false, "warning", "status.running"],
				[true, true, "warning", "status.running"],
				[false, false, "success", "status.ok"],
				[false, true, "error", "status.error"],
			] as const) {
				const text = render(isPartial, isError, expanded);
				expect(text).toStartWith(`[${role}]${icon(key)}`);
				expect(text).toContain(`[toolTitle]${name}[/]`);
				expect(text).toContain("echo ok");
			}
		}
	});
	it.each(["bash", "powershell"])("aligns %s running and collapsed titles", (name) => {
		const { pi, tool } = capturePi();
		registerShellTool(pi, okFactory, makeToolContext(), { ...bashOpts, name });
		const theme = makeTheme();
		const call = stripVTControlCharacters(
			tool.renderCall?.({ command: "echo ok" }, theme, makeRenderCtx())?.render(120)[0] ?? "",
		);
		const collapsed = stripVTControlCharacters(renderCollapsed(theme, name, "echo ok", "done"));
		expect(call).toStartWith(icon("status.running"));
		expect(visibleWidth(call.slice(0, call.indexOf(name)))).toBe(3);
		expect(visibleWidth(collapsed.slice(0, collapsed.indexOf(name)))).toBe(3);
	});
	it("clamps renderCall to small terminal widths", () => {
		const { pi, tool } = capturePi();
		registerShellTool(pi, okFactory, makeToolContext({ terminalWidth: () => 24 }), bashOpts);

		const text = tool.renderCall?.(
			{
				command: 'printf "very very very long line"\necho second\necho third',
				timeout: 30,
			},
			makeTheme(),
			makeRenderCtx(),
		);

		expect(text).toBeDefined();
		const rendered = text?.render(24).join("\n") ?? "";
		for (const line of rendered.split("\n")) {
			expect(visibleWidth(line)).toBeLessThanOrEqual(24);
		}
	});

	it("combines a collapsed command and result into one compact row", () => {
		const { pi, tool } = capturePi();
		// Pin a wide width so the compact row isn't truncated by another test's terminalWidth mutation.
		registerShellTool(pi, okFactory, makeToolContext({ terminalWidth: () => 120 }), bashOpts);
		const theme = makeTheme({ tag: true });
		const collapsedCtx = makeRenderCtx({ state: { collapsed: true } });
		const call = tool.renderCall?.(
			{ command: "bun test && bun run lint && git diff --check", timeout: 30 },
			theme,
			collapsedCtx,
		);
		const result = tool.renderResult?.(
			{
				content: [{ type: "text", text: "one\ntwo" }],
				details: {
					_type: "bashResult",
					text: "one\ntwo",
					exitCode: 0,
					command: "bun test && bun run lint && git diff --check",
					durationMs: 2_450,
				},
			},
			undefined,
			theme,
			collapsedCtx,
		);

		expect(call?.getText()).toBe("");
		const openCall = tool.renderCall?.({ command: "echo hello" }, theme, makeRenderCtx());
		const hiddenCall = tool.renderCall?.(
			{ command: "echo hello" },
			theme,
			makeRenderCtx({ state: { collapsed: true }, lastComponent: openCall }),
		);
		expect(hiddenCall?.getText()).toBe("");
		expect(hiddenCall?.render(80)).toEqual([]);
		expect(result?.getText()).toContain("bun test && bun run lint && git diff --check");
		expect(result?.getText()).toContain("<muted>2 lines · 2.5s</muted>");
		expect(result?.render(24).join("\n")).toContain("…");
	});

	it("prefers the host-recorded duration over the stored one", () => {
		const { pi, tool } = capturePi();
		registerShellTool(pi, okFactory, makeToolContext({ terminalWidth: () => 120 }), bashOpts);
		const ctx = makeRenderCtx({ state: { collapsed: true } });
		const details = {
			_type: "bashResult",
			text: "one",
			exitCode: 0,
			command: "x",
			durationMs: 2_450,
		};
		const row = (durationMs?: number) =>
			tool
				.renderResult?.(
					{ content: [{ type: "text", text: "one" }], details },
					undefined,
					makeTheme({ tag: true }),
					{ ...ctx, durationMs },
				)
				?.getText();
		expect(row(7_000)).toMatch(/<muted>1 line · 7(\.0)?s<\/muted>/);
		expect(row(undefined)).toMatch(/<muted>1 line · 2\.5s<\/muted>/);
	});

	it("restores full output when an elapsed card is expanded", () => {
		const { pi, tool } = capturePi();
		registerShellTool(pi, okFactory, makeToolContext(), bashOpts);
		const result = tool.renderResult?.(
			{
				content: [{ type: "text", text: "one\ntwo" }],
				details: {
					_type: "bashResult",
					text: "one\ntwo",
					exitCode: 0,
					command: "printf one",
					durationMs: 100,
				},
			},
			undefined,
			makeTheme(),
			makeRenderCtx({ expanded: true, state: { collapsed: true } }),
		);

		expect(result?.getText()).toContain("one");
		expect(result?.getText()).toContain("two");
		expect(result?.getText()).not.toContain("✓ bash");
	});

	it("collapses structured errors and restores the exact diagnostic on expansion", () => {
		const { pi, tool } = capturePi();
		registerShellTool(pi, emptyFactory, makeToolContext(), bashOpts);
		const theme = makeTheme();
		const diagnostic = "AssertionError: expected 1 to equal 2";
		const result = {
			content: [{ type: "text", text: diagnostic }],
			details: {
				_type: "bashResult",
				text: diagnostic,
				exitCode: 1,
				command: "bun test",
				durationMs: 100,
			},
		};
		const render = (state: Record<string, unknown>, expanded = false) => {
			const component = tool.renderResult?.(
				result,
				{ isPartial: false },
				theme,
				makeRenderCtx({ isError: true, expanded, state }),
			);
			return component?.render(120).join("\n") ?? "";
		};

		expect(render({ timer: 1 })).toContain(diagnostic);
		expect(render({ timer: 1 })).toContain("───");
		expect(render({ collapsed: true })).toContain("✗  bash · exit 1");
		expect(render({ collapsed: true }, true)).toContain(diagnostic);

		const partial =
			tool
				.renderResult?.(result, { isPartial: true }, theme, makeRenderCtx({ isError: true }))
				?.getText() ?? "";
		expect(partial).toContain(diagnostic);
		expect(partial.split("\n")).toHaveLength(1);
	});

	it("frames single-line output like multi-line (no inline row)", () => {
		const { pi, tool } = capturePi();
		registerShellTool(pi, emptyFactory, makeToolContext(), bashOpts);
		const theme = makeTheme();
		const strip = (s: string) => s.replace(/\u001b\[[0-9;]*m/g, "");
		const single = {
			content: [{ type: "text", text: "Checked 382 files" }],
			details: {
				_type: "bashResult",
				text: "Checked 382 files",
				exitCode: 0,
				command: "bun run check",
				durationMs: 0,
			},
		};
		const collapsed =
			tool.renderResult?.(single, { isPartial: false }, theme, makeRenderCtx())?.getText() ?? "";
		// Single-line output is now framed just like multi-line — no inline row,
		// no "✓ exit 0" header; the rules carry status by color.
		expect(collapsed).toContain("───");
		expect(collapsed).toContain("Checked 382 files");
		// Body starts at the title column (2-cell icon + space).
		expect(strip(collapsed)).toMatch(/^ {3}Checked 382 files/m);
		expect(strip(collapsed)).not.toContain("✓ exit 0");
		const expanded =
			tool
				.renderResult?.(single, { isPartial: false }, theme, makeRenderCtx({ expanded: true }))
				?.getText() ?? "";
		// expanded single-line should still have the solid close
		expect(expanded).toContain("───");
		const multi = {
			content: [{ type: "text", text: "a\nb\nc" }],
			details: {
				_type: "bashResult",
				text: "a\nb\nc",
				exitCode: 0,
				command: "echo",
				durationMs: 0,
			},
		};
		const multiOut =
			tool.renderResult?.(multi, { isPartial: false }, theme, makeRenderCtx())?.getText() ?? "";
		expect(multiOut).toContain("───");
		// Framed view drops the `✓ exit 0` header — the collapsed row already carries it.
		expect(multiOut).not.toContain("✓ exit 0");
	});

	it("frames completed generic results but leaves partial results open", () => {
		const { pi, tool } = capturePi();
		registerShellTool(pi, emptyFactory, makeToolContext(), bashOpts);
		if (!tool.renderResult) throw new Error("renderResult not registered");
		const renderResult = tool.renderResult;
		const render = (isError: boolean, isPartial: boolean) =>
			renderResult(
				{ content: [{ type: "text", text: isError ? "failed" : "done" }], details: undefined },
				{ isPartial },
				keyedTheme,
				makeRenderCtx({ isError }),
			)
				.render(20)
				.join("\n");

		expect(render(false, false)).toContain("[success]───");
		expect(render(false, false)).not.toContain("└─");
		expect(render(true, false)).toContain("[error]───");
		expect(render(true, false)).not.toContain("└─");
		expect(render(false, true)).not.toContain("[success]───");
	});

	it("shows the latest five lines while a command runs", () => {
		const { pi, tool } = capturePi();
		registerShellTool(pi, emptyFactory, makeToolContext(), bashOpts);
		const rendered = tool
			.renderResult?.(
				{
					content: [{ type: "text", text: "one\ntwo\nthree\nfour\nfive\nsix" }],
					details: undefined,
				},
				{ isPartial: true },
				makeTheme(),
				makeRenderCtx(),
			)
			?.getText();

		expect(
			rendered
				?.replace(/\u001b\[[0-9;]*m/g, "")
				.split("\n")
				.map((line) => line.trim()),
		).toEqual(["two", "three", "four", "five", "six"]);
	});

	it("tints the frame rules green on success and red on failure", () => {
		const { pi, tool } = capturePi();
		registerShellTool(pi, emptyFactory, makeToolContext(), bashOpts);
		// exitCode drives the rule tint; isError:false keeps the framed (non-error) branch
		// so a non-zero exit still renders framed output with red rules.
		const render = (exitCode: number | null) =>
			tool
				.renderResult?.(
					{
						content: [{ type: "text", text: "a\nb\nc" }],
						details: {
							_type: "bashResult",
							text: "a\nb\nc",
							exitCode,
							command: "x",
							durationMs: 0,
						},
					},
					{ isPartial: false },
					keyedTheme,
					makeRenderCtx(),
				)
				?.getText() ?? "";
		expect(render(0)).toContain("[success]───"); // close painted success
		expect(render(0)).not.toContain("└─");
		expect(render(1)).toContain("[error]───"); // non-zero exit → red close
		expect(render(1)).not.toContain("└─");
		expect(render(null)).toContain("[success]───"); // completed return without a failure is success
	});

	it("collapses a non-zero exit thrown by Pi's built-in bash tool", async () => {
		const { pi, tool } = capturePi();
		registerShellTool(
			pi,
			() => ({
				execute: async () => {
					throw new Error("test failed\n\nCommand exited with code 1");
				},
			}),
			makeToolContext(),
			bashOpts,
		);

		const execute = tool.execute as (
			...args: unknown[]
		) => Promise<ToolResultLike & { isError?: boolean }>;
		const result = await execute("call-1", { command: "bun test" }, undefined, undefined, {});
		expect(result.isError).toBe(true);
		expect(result.details).toMatchObject({ _type: "bashResult", exitCode: 1 });

		const rendered = tool.renderResult?.(
			result,
			{ isPartial: false },
			makeTheme(),
			makeRenderCtx({ isError: true, state: { collapsed: true } }),
		);
		expect(rendered?.getText()).toContain("✗  bash · exit 1");
	});

	it("registers, labels, and collapses under the configured tool name", () => {
		const { pi, tool, names } = capturePi();
		registerShellTool(pi, okFactory, makeToolContext({ terminalWidth: () => 120 }), {
			name: "powershell",
			summarize: () => "Get-ChildItem",
		});
		const theme = makeTheme({ tag: true });
		const call = tool.renderCall?.({ command: "Get-ChildItem -Force" }, theme, makeRenderCtx());
		const collapsed = tool.renderResult?.(
			{
				content: [{ type: "text", text: "a" }],
				details: { _type: "bashResult", text: "a", exitCode: 0, command: "x", durationMs: 0 },
			},
			undefined,
			theme,
			makeRenderCtx({ state: { collapsed: true } }),
		);

		expect(names).toEqual(["powershell"]);
		expect(call?.getText()).toMatch(/powershell.*<dim>Get-ChildItem -Force/);
		expect(collapsed?.getText()).toContain("<dim>x</dim>");
	});

	it("marks output matching failurePattern as exit 1 when no code is reported", async () => {
		const { pi, tool } = capturePi();
		registerShellTool(
			pi,
			() => ({
				execute: async () => ({
					content: [{ type: "text" as const, text: "foo: command not found" }],
					details: undefined,
				}),
			}),
			makeToolContext(),
			bashOpts,
		);
		const execute = tool.execute as (...args: unknown[]) => Promise<ToolResultLike>;
		const result = await execute("call-1", { command: "foo" }, undefined, undefined, {});
		expect(result.details).toMatchObject({ _type: "bashResult", exitCode: 1, command: "foo" });
	});
});

test("fileChangeText shows the whole write content and every edit hunk", () => {
	expect(fileChangeText({ action: "write", content: "a\nb" })).toBe("a\nb");
	expect(fileChangeText({ action: "write", content: "" })).toBe("(empty file)");
	expect(fileChangeText({ action: "read" })).toBe("");
	expect(
		fileChangeText({
			action: "edit",
			edits: [
				{ op: "replace", pos: "1#AAA", end: "2#BBB", lines: ["x"] },
				{ oldText: "old", newText: "new" },
				{ op: "replace" },
			],
		}),
	).toBe('@@ replace 1#AAA..2#BBB\n+x\n@@ replace exact text\n-old\n+new\n{"op":"replace"}');
});
