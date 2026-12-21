import { afterAll, afterEach, describe, expect, it, spyOn } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import {
	getPngDimensions,
	Markdown,
	resetCapabilitiesCache,
	setCapabilities,
	setCellDimensions,
} from "@earendil-works/pi-tui";
import { renderDirectives } from "../src/directives.js";
import { patchImagePayloads, renderImageRows } from "../src/image.js";
import pixDisplayExtension from "../src/index.js";
import tablesExtension from "../src/tables.js";

// 1×1 transparent PNG.
const PNG = Buffer.from(
	"iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==",
	"base64",
);
const dir = mkdtempSync(join(tmpdir(), "pix-image-"));
const file = join(dir, "dot.png");
writeFileSync(file, PNG);

const ANSI_RE = /\x1b\[[0-?]*[ -/]*[@-~]/g;
const identity = (text: string) => text;
// SAFETY: every MarkdownTheme member is a string styler; identity keeps text plain.
const theme = new Proxy({}, { get: () => identity }) as ConstructorParameters<typeof Markdown>[3];

function render(markdown: string, width = 40): readonly string[] {
	return new Markdown(renderDirectives(markdown, width), 0, 0, theme).render(width);
}

afterEach(() => resetCapabilitiesCache());
afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe("::image", () => {
	it("emits a Kitty image sequence and reserves its rows", () => {
		setCapabilities({ images: "kitty", trueColor: true, hyperlinks: false });
		const lines = render(`a\n\n::image[dot]{src="${pathToFileURL(file).href}" width=4}\n\nb`);
		const image = lines.findIndex((line) => line.includes("\x1b_G"));
		expect(image).toBeGreaterThan(0);
		expect(lines[0]?.trimEnd()).toBe("a");
		expect(lines.at(-1)?.trimEnd()).toBe("b");
	});

	it("falls back to text when the terminal has no image protocol", () => {
		setCapabilities({ images: null, trueColor: true, hyperlinks: false });
		const text = render(`::image[dot]{src="${file}"}`).join("\n").replace(ANSI_RE, "");
		expect(text).toContain("[Image: dot.png [image/png] 1x1]");
	});

	it("explains a remote, missing or unsupported source instead of loading it", () => {
		const text = (src: string) =>
			render(`::image[x]{src="${src}"}`, 200).join("").replace(ANSI_RE, "").trim();
		expect(text("https://example.com/a.png")).toBe("(image: x: only file:// or absolute paths)");
		expect(text(join(dir, "missing.png"))).toBe("(image: x: not found)");
		expect(text(join(dir, "a.txt"))).toBe("(image: x: unsupported type)");
		// A Windows path keeps its backslashes through the attribute parser.
		const win = render('::image[]{src="C:\\a\\b.png"}', 200).join("").replace(ANSI_RE, "");
		expect(win).toContain("C:\\a\\b.png");
	});

	it("stays literal inside a code fence or without src", () => {
		const md = '```\n::image[x]{src="/a.png"}\n```\n::image[x]';
		expect(renderDirectives(md, 40)).toBe(md);
	});

	it("downscales a large image to the pixels its cells show", () => {
		setCapabilities({ images: "kitty", trueColor: true, hyperlinks: false });
		setCellDimensions({ widthPx: 10, heightPx: 20 });
		const req = createRequire(import.meta.resolve("@earendil-works/pi-coding-agent"));
		const photon = req("@silvia-odwyer/photon-node");
		const big = new photon.PhotonImage(new Uint8Array(4000 * 2000 * 4).fill(255), 4000, 2000);
		const data = Buffer.from(big.get_bytes()).toString("base64");
		big.free();
		const payload = (rows: string[]) =>
			[...rows.join("").matchAll(/\x1b_G[^;]*;([^\x1b]*)\x1b\\/g)].map((m) => m[1]).join("");
		// 50 columns at 10 px: the 4000 px source shrinks to 500 px wide, aspect kept.
		const shown = payload(renderImageRows(data, "image/png", 80, { maxWidthCells: 50 }));
		expect(getPngDimensions(shown)).toEqual({ widthPx: 500, heightPx: 250 });
		// Already within its cells: passed through untouched.
		const small = payload(
			renderImageRows(PNG.toString("base64"), "image/png", 80, { maxWidthCells: 4 }),
		);
		expect(small).toBe(PNG.toString("base64"));
	});

	it("deletes Kitty images on TUI quit, not on session replacement or in other modes", async () => {
		const handlers = new Map<string, (event: { reason: string }, ctx: ExtensionContext) => void>();
		const pi = {
			on: (name: string, handler: (event: { reason: string }, ctx: ExtensionContext) => void) => {
				handlers.set(name, handler);
			},
		};
		// SAFETY: the test only emits session_shutdown; other registered handlers are not called.
		await pixDisplayExtension(pi as ExtensionAPI);
		const write = spyOn(process.stdout, "write").mockImplementation(() => true);
		try {
			const shutdown = handlers.get("session_shutdown");
			expect(shutdown).toBeDefined();
			setCapabilities({ images: "kitty", trueColor: true, hyperlinks: false });
			shutdown?.({ reason: "reload" }, { mode: "tui" } as ExtensionContext);
			shutdown?.({ reason: "quit" }, { mode: "print" } as ExtensionContext);
			expect(write).not.toHaveBeenCalled();
			shutdown?.({ reason: "quit" }, { mode: "tui" } as ExtensionContext);
			expect(write).toHaveBeenCalledWith("\x1b_Ga=d,d=A,q=2\x1b\\");
			write.mockClear();
			setCapabilities({ images: null, trueColor: true, hyperlinks: false });
			shutdown?.({ reason: "quit" }, { mode: "tui" } as ExtensionContext);
			expect(write).not.toHaveBeenCalled();
		} finally {
			write.mockRestore();
		}
	});
});

describe("::image framing and table cells", () => {
	const KITTY = /\x1b_G[^;]*c=(\d+),r=(\d+)[^;]*;/;
	const plain = (line: string) => line.replace(/\x1b_G[^\x1b]*\x1b\\/g, "").replace(ANSI_RE, "");
	const src = `src="${file}"`;
	let styled = false;
	const styleTables = () => {
		if (styled) return;
		styled = true;
		let start: ((event: object, ctx: object) => void) | undefined;
		// SAFETY: the tables extension only calls pi.on("session_start", ...), which this stub covers.
		tablesExtension({
			on: (_e: string, h: typeof start) => (start = h),
		} as unknown as ExtensionAPI);
		start?.(
			{},
			{ mode: "tui", ui: { theme: { bold: identity, fg: (_c: string, t: string) => t } } },
		);
	};
	const kitty = () => {
		setCapabilities({ images: "kitty", trueColor: true, hyperlinks: false });
		setCellDimensions({ widthPx: 10, heightPx: 20 });
	};

	it("frames a standalone image like math and Mermaid", () => {
		kitty();
		const lines = render(`::image[dot]{${src} width=6}`, 40).map(plain);
		const top = lines.findIndex((line) => line.includes("╭"));
		expect(top).toBeGreaterThanOrEqual(0);
		expect(lines.slice(top).some((line) => line.includes("╰"))).toBe(true);
	});

	it("keeps the Kitty payload out of the Markdown source and restores it after render", () => {
		kitty();
		patchImagePayloads();
		const md = renderDirectives(`::image[dot]{${src} width=6}`, 40);
		expect(md).toContain(",pix=");
		expect(md).not.toContain(PNG.toString("base64").slice(0, 40));
		const lines = new Markdown(md, 0, 0, theme).render(40).join("\n");
		expect(lines).toContain(PNG.toString("base64").slice(0, 40));
		expect(lines).not.toContain(",pix=");
	});

	it("sizes width=N% as a share of the reply or the table column", () => {
		kitty();
		styleTables();
		const cols = (lines: readonly string[]) =>
			Number(KITTY.exec(lines.find((l) => KITTY.test(l)) ?? "")?.[1]);
		const half = cols(render(`::image[dot]{${src} width=50%}`, 60));
		const full = cols(render(`::image[dot]{${src} width=100%}`, 60));
		expect(half).toBeGreaterThan(0);
		expect(Math.abs(full / 2 - half)).toBeLessThanOrEqual(1);
		const md = (w: string) => `| No | Gambar |\n|---|---|\n| 1 | ::image[dot]{${src} width=${w}} |`;
		const cell = (w: string) =>
			cols(new Markdown(renderDirectives(md(w), 60), 0, 0, theme).render(60));
		expect(cell("100%")).toBeGreaterThan(cell("50%"));
		expect(Math.abs(cell("100%") / 2 - cell("50%"))).toBeLessThanOrEqual(1);
	});

	it("draws a Kitty image inside a table cell, rows reserved and borders aligned", () => {
		kitty();
		styleTables();
		const md = `| No | Gambar |\n|---|---|\n| 1 | ::image[dot]{${src} width=6} |\n| 2 | teks |`;
		const lines = new Markdown(renderDirectives(md, 40), 1, 0, theme).render(42);
		const row = lines.findIndex((line) => KITTY.test(line));
		expect(row).toBeGreaterThan(0);
		const [, cols, rows] = KITTY.exec(lines[row] ?? "") ?? [];
		expect(Number(cols)).toBe(6);
		// The cell is as tall as the image, and every row keeps the same right border column.
		const height = Number(rows);
		const body = lines.slice(row, row + height).map(plain);
		expect(body.every((line) => line.trimEnd().endsWith("│"))).toBe(true);
		expect(new Set(body.map((line) => line.trimEnd().length)).size).toBe(1);
		expect(plain(lines.join("\n"))).not.toContain("::image");
		expect(lines.join("")).not.toContain("\u2800");
	});

	it("shows a text placeholder in a cell when the terminal has no Kitty images", () => {
		setCapabilities({ images: null, trueColor: true, hyperlinks: false });
		styleTables();
		const md = `| No | Gambar |\n|---|---|\n| 1 | ::image[dot]{${src}} |`;
		const text = new Markdown(renderDirectives(md, 60), 0, 0, theme)
			.render(60)
			.map(plain)
			.join("\n");
		expect(text).toContain("[image: dot]");
		expect(text).not.toContain("::image");
	});
});
