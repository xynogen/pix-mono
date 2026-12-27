import { describe, expect, it } from "bun:test";
import { mkdtemp, readdir } from "node:fs/promises";
import { join } from "node:path";
import { stripVTControlCharacters } from "node:util";
import { visibleWidth } from "@earendil-works/pi-tui";
import { icon } from "@xynogen/pix-pretty/icon-catalog";
import { renderCollapsed } from "@xynogen/pix-pretty/render-row";
import {
	capturePi,
	makeRenderCtx,
	makeTheme,
	makeToolContext,
} from "@xynogen/pix-pretty/test-utils";
import type { ThemeLike } from "@xynogen/pix-pretty/types";
import { tempDir } from "@xynogen/pix-runtime/paths";
import { registerWriteTool } from "../src/write";

const noopFactory = () => ({ execute: async () => ({ content: [], details: undefined }) });
const noopTrack = () => {};

describe("registerWriteTool", () => {
	it("aligns the running title with the collapsed title", () => {
		const { pi, tool } = capturePi();
		registerWriteTool(pi, noopFactory, makeToolContext(), noopTrack);
		const theme = makeTheme();
		const call = stripVTControlCharacters(
			tool.renderCall?.({ path: "package.json" }, theme, makeRenderCtx())?.render(120)[0] ?? "",
		);
		const collapsed = stripVTControlCharacters(
			renderCollapsed(theme, "write", "package.json", "saved"),
		);
		expect(call).toStartWith(icon("status.running"));
		expect(visibleWidth(call.slice(0, call.indexOf("write")))).toBe(3);
		expect(visibleWidth(collapsed.slice(0, collapsed.indexOf("write")))).toBe(3);
	});
	it("registers a tool named 'write'", () => {
		const { pi, names } = capturePi();
		registerWriteTool(pi, noopFactory, makeToolContext(), noopTrack);
		expect(names).toEqual(["write"]);
	});

	it("recomputes a new-file result preview when expanded mode changes", () => {
		const { pi, tool } = capturePi();
		registerWriteTool(pi, noopFactory, makeToolContext(), noopTrack);
		const theme = makeTheme();
		const state: Record<string, unknown> = { timer: 1 };
		const result = {
			content: [{ type: "text", text: "written" }],
			details: { _type: "new", lines: 2, content: "one\ntwo", filePath: "sample.ts" },
		};
		const ctx = makeRenderCtx({ state });

		tool.renderResult?.(result, undefined, theme, { ...ctx, expanded: false });
		const collapsedKey = state._nfk;
		tool.renderResult?.(result, undefined, theme, { ...ctx, expanded: true });

		expect(collapsedKey).toBeDefined();
		expect(state._nfk).not.toBe(collapsedKey);

		const callState: Record<string, unknown> = {};
		const callCtx = makeRenderCtx({ state: callState });
		tool.renderCall?.({ path: "definitely-new-preview.ts", content: "one\ntwo" }, theme, {
			...callCtx,
			expanded: false,
		});
		const previewKey = callState._previewKey;
		tool.renderCall?.({ path: "definitely-new-preview.ts", content: "one\ntwo" }, theme, {
			...callCtx,
			expanded: true,
		});
		expect(previewKey).toBeDefined();
		expect(callState._previewKey).not.toBe(previewKey);
	});

	it("never shrinks the streaming create preview while a new chunk highlights", async () => {
		// Regression: each chunk reset the card to its header row, so once the card's top
		// had scrolled off-screen pi-tui cleared and repainted the whole terminal.
		const { pi, tool } = capturePi();
		registerWriteTool(pi, noopFactory, makeToolContext(), noopTrack);
		const theme = makeTheme();
		const state: Record<string, unknown> = {};
		let settle = () => {};
		const ctx = {
			...makeRenderCtx({ state }),
			invalidate: () => settle(),
		};
		const paint = async (content: string) => {
			const landed = new Promise<void>((resolve) => {
				settle = resolve;
			});
			const rows = tool.renderCall?.({ path: "streaming-new.ts", content }, theme, ctx)?.render(80);
			await landed;
			return rows?.length ?? 0;
		};
		const first = "const a = 1;\nconst b = 2;\nconst c = 3;";
		await paint(first);
		const settled = tool.renderCall?.({ path: "streaming-new.ts", content: first }, theme, ctx);
		const settledRows = settled?.render(80).length ?? 0;
		// The next chunk renders synchronously before its highlight resolves.
		const whileHighlighting = await paint(`${first}\nconst d = 4;`);
		expect(settledRows).toBeGreaterThan(1);
		expect(whileHighlighting).toBeGreaterThanOrEqual(settledRows);
	});

	it("collapses structured errors and restores the exact diagnostic on expansion", () => {
		const { pi, tool } = capturePi();
		registerWriteTool(pi, noopFactory, makeToolContext(), noopTrack);
		// This test asserts on the exact fg key in framing rules, so tag every key.
		const theme: ThemeLike = {
			fg: (key: string, value: string) => `[${key}]${value}[/${key}]`,
			bold: (value: string) => value,
		};
		const diagnostic = "EACCES: permission denied, open 'locked.ts'";
		const result = {
			content: [{ type: "text", text: diagnostic }],
			details: { _type: "new", lines: 1, content: "value", filePath: "locked.ts" },
		};
		const render = (
			state: Record<string, unknown>,
			expanded = false,
			isPartial = false,
			width = 80,
			renderTheme: ThemeLike = theme,
		) =>
			tool
				.renderResult?.(
					result,
					{ isPartial },
					renderTheme,
					makeRenderCtx({ isError: true, expanded, state }),
				)
				?.render(width) ?? [];

		expect(render({ timer: 1 })[0]).toContain(diagnostic);
		expect(render({ timer: 1 }).at(-1)).toBe(`[error]${"─".repeat(80)}[/error]`);
		expect(render({ timer: 1 }).join("\n")).toContain(diagnostic);
		const collapsed = render({ collapsed: true }, false, false, 80, makeTheme()).join("\n");
		expect(collapsed).toContain("write");
		expect(collapsed).toContain("locked.ts");
		expect(collapsed).toContain("failed");
		expect(render({ collapsed: true }, false, false, 80, makeTheme())).toHaveLength(1);
		expect(render({ collapsed: true }, true).join("\n")).toContain(diagnostic);
		expect(render({ collapsed: true }, true).at(-1)).toBe(`[error]${"─".repeat(80)}[/error]`);
		expect(render({}, false, true)).toEqual([expect.stringContaining(diagnostic)]);
	});
});

it("creates the file exactly as named, keeping a leading @ and Unicode spaces", async () => {
	const cwd = await mkdtemp(join(tempDir(), "write-path-"));
	const { pi, tool } = capturePi();
	registerWriteTool(pi, noopFactory, { ...makeToolContext(), cwd }, noopTrack);
	const execute = tool.execute as (...args: unknown[]) => Promise<{ isError?: boolean }>;
	const names = ["@a.ts", "x\u3000y.md"];
	for (const path of names) {
		const result = await execute("id", { path, content: "new" }, undefined, undefined, { cwd });
		expect(result.isError).not.toBe(true);
	}
	expect((await readdir(cwd)).sort()).toEqual(names.sort());
});
