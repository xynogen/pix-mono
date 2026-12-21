/**
 * `::image[alt]{src="file:///abs/path.png" width=50%}` — a local image in an
 * assistant reply. `width` is a percentage of the space it sits in (the reply, or a
 * table column), or a bare number of terminal columns.
 * Display only, like the other directives.
 *
 * Only `file://` URLs and absolute paths: a remote image is downloaded first by a
 * visible tool call, so rendering never touches the network.
 */
import { basename } from "node:path";
import { FG_DIM, RST } from "@xynogen/pix-pretty/ansi";
import {
	getCapabilities,
	getCellDimensions,
	getImageDimensions,
	Image,
	Markdown,
} from "@xynogen/pix-pretty/tui";
import { readFileSync, statSync } from "@xynogen/pix-runtime/fs";
import { wrapMethod } from "@xynogen/pix-runtime/patch";
import { localFilePath, requireFrom } from "@xynogen/pix-runtime/paths";

const IMAGE = /^::image\[([^\]\n]*)\](?:\{([^}\n]*)\})?\s*$/;
// Read synchronously during render, so bound the bytes one directive can load.
const MAX_BYTES = 8 * 1024 * 1024;
const MIME: Record<string, string> = {
	png: "image/png",
	jpg: "image/jpeg",
	jpeg: "image/jpeg",
	gif: "image/gif",
	webp: "image/webp",
};
const NBSP = "\u00a0";
// Braille blank: one column wide and not whitespace, so Pi lays it out as one unbroken word.
const CELL_MARK = "\u2800";
const CELL_MARKS = /\u2800+/g;
// Default image width inside a table cell, in columns.
const CELL_COLS = 24;

/** `width` counts terminal columns; `percent` (1-100) is a share of the space, set instead. */
export type ImageDirective = { alt: string; src: string; width?: number; percent?: number };

export function parseImage(
	line: string,
	attrs: (raw: string | undefined) => Record<string, string>,
): ImageDirective | undefined {
	const match = IMAGE.exec(line);
	if (!match) return undefined;
	const { src, width } = attrs(match[2]);
	if (!src) return undefined;
	const percent = /^(\d+(?:\.\d+)?)%$/.exec(width?.trim() ?? "")?.[1];
	if (percent)
		return { alt: match[1] ?? "", src, percent: Math.min(100, Number(percent)) || undefined };
	const cells = Number(width);
	return { alt: match[1] ?? "", src, width: cells > 0 ? cells : undefined };
}

/** Columns an image may use in `space` columns: its percentage, its width, or `fallback`. */
function imageCols(image: ImageDirective, space: number, fallback: number): number {
	const want = image.percent
		? Math.round((space * image.percent) / 100)
		: (image.width ?? fallback);
	return Math.max(1, Math.min(want, space));
}

// Pi may re-render a message many times; keep the encoded rows per file version and width.
// Insertion-ordered, so dropping the first key evicts the oldest entry.
const cache = new Map<string, string[]>();
const MAX_CACHE = 16;

/** A dim one-line reason the image is not shown. Markdown punctuation is escaped. */
function note(text: string): string[] {
	return [`${FG_DIM}(image: ${text.replace(/[\\`*_]/g, "\\$&")})${RST}`];
}

/**
 * Rows for one image: terminal image sequences when the terminal supports them, else
 * Pi's text fallback. Blank rows are kept as NBSP so Markdown reserves the image height.
 */
export function renderImage(image: ImageDirective, width: number): string[] {
	const path = localFilePath(image.src);
	if (!path) return note(`${image.alt || image.src}: only file:// or absolute paths`);
	const mime = MIME[path.split(".").pop()?.toLowerCase() ?? ""];
	if (!mime) return note(`${image.alt || path}: unsupported type`);
	let size: number;
	let mtime: number;
	try {
		({ size, mtimeMs: mtime } = statSync(path));
	} catch {
		return note(`${image.alt || path}: not found`);
	}
	if (size > MAX_BYTES) return note(`${image.alt || path}: larger than 8 MB`);
	const key = `${path}\0${mtime}\0${size}\0${width}\0${image.width ?? ""}`;
	const hit = cache.get(key);
	if (hit) return hit;
	let data: string;
	try {
		data = readFileSync(path).toString("base64");
	} catch {
		return note(`${image.alt || path}: unreadable`);
	}
	const rows = renderImageRows(data, mime, width, {
		maxWidthCells: Math.min(image.width ?? 60, width),
		filename: basename(path),
	});
	cache.set(key, rows);
	if (cache.size > MAX_CACHE) cache.delete(cache.keys().next().value ?? "");
	return rows;
}

/** A standalone `::image`, boxed like math and Mermaid when the terminal draws Kitty images. */
export function renderImageBlock(image: ImageDirective, width: number): string[] {
	const cols = imageCols(image, width - FRAME_COLS, 60);
	return frameImage(renderImage({ ...image, width: cols }, width), width);
}

export type CellImage = { seq: string; cols: number };

/**
 * An `::image` table cell: placeholder text for Pi's table layout, plus the Kitty image that
 * replaces it after layout. Other terminals get a short label: iTerm2 draws upward from the
 * cursor, so its image cannot sit inside a cell.
 */
export function cellImage(
	image: ImageDirective,
	maxCols: number,
): { text: string; image?: CellImage } {
	const label = { text: `${FG_DIM}[image: ${image.alt || basename(image.src)}]${RST}` };
	if (getCapabilities().images !== "kitty") return label;
	const cols = imageCols(image, maxCols, CELL_COLS);
	const rows = renderImage({ ...image, width: cols }, cols + 2);
	const seq = rows[0] ?? "";
	const drawn = Number(/[;,]c=(\d+)/.exec(seq)?.[1]);
	// A one-row note (missing, unsupported) explains itself better than the bare label.
	if (!(drawn > 0)) return rows.length === 1 ? { text: seq } : label;
	return {
		text: CELL_MARK.repeat(drawn) + "\n".repeat(rows.length - 1),
		image: { seq, cols: drawn },
	};
}

/**
 * Put each image over its placeholder in reading order, or undefined when Pi wrapped a
 * placeholder apart. Markdown skips its left padding on image lines, so `indent` adds it back.
 * Spaces, not a cursor jump, cover the cells: Kitty keeps an image when text is written under it.
 */
export function placeCellImages(
	lines: readonly string[],
	images: readonly CellImage[],
	indent: string,
): string[] | undefined {
	let next = 0;
	let broken = false;
	const out = lines.map((line) => {
		let placed = false;
		const row = line.replace(CELL_MARKS, (run) => {
			const image = images[next++];
			if (image?.cols !== run.length) broken = true;
			placed = true;
			return `${image?.seq ?? ""}${" ".repeat(run.length)}`;
		});
		return placed ? indent + row : row;
	});
	return broken || next !== images.length ? undefined : out;
}

/** Plain spaces in place of image placeholders, for a table Pi wrapped too narrow to hold them. */
export function blankCellImages(lines: readonly string[]): string[] {
	return lines.map((line) => line.replace(CELL_MARKS, (run) => " ".repeat(run.length)));
}

type RowOptions = { maxWidthCells: number; maxHeightCells?: number; filename?: string };
type Dimensions = { widthPx: number; heightPx: number };

/** Image rows through Pi's `Image`; blank rows become NBSP so Markdown keeps the height. */
export function renderImageRows(
	data: string,
	mime: string,
	width: number,
	options: RowOptions,
): string[] {
	const source = getImageDimensions(data, mime) ?? undefined;
	const png =
		source && getCapabilities().images ? fitToCells(data, source, width, options) : undefined;
	const [shown, type] = png ? [png, "image/png"] : [data, mime];
	const dims = getImageDimensions(shown, type) ?? undefined;
	return new Image(shown, type, { fallbackColor: (s) => `${FG_DIM}${s}${RST}` }, options, dims)
		.render(width)
		.map((row) => row || NBSP);
}

type PhotonImage = { get_bytes(): Uint8Array; free(): void };
type Photon = {
	PhotonImage: { new_from_byteslice(bytes: Uint8Array): PhotonImage };
	resize(image: PhotonImage, width: number, height: number, filter: number): PhotonImage;
};
// photon's SamplingFilter.Lanczos3, the filter Pi's own image resize uses.
const LANCZOS3 = 5;
let photon: Photon | null | undefined;

/** Pi's photon-node (a Pi dependency, not ours): the running CLI's copy, else the peer install's. */
function loadPhoton(): Photon | null {
	if (photon !== undefined) return photon;
	photon = null;
	const hosts = [
		() => process.argv[1] ?? "",
		// ESM-only package (no `require` export): resolve it the ESM way.
		() => import.meta.resolve("@earendil-works/pi-coding-agent"),
	];
	for (const host of hosts) {
		try {
			// SAFETY: photon-node is CommonJS with this API; Pi's utils/photon.ts makes the same calls.
			photon = requireFrom(host())("@silvia-odwyer/photon-node") as Photon;
			break;
		} catch {
			// Not resolvable from this host: try the next one.
		}
	}
	return photon;
}

/**
 * The image as a PNG no larger than the pixels its cells show, or undefined when it
 * already fits or cannot be resized. A terminal shows no more than that anyway, and
 * herdr drops a Kitty image whose decoded RGBA exceeds its transfer budget (~30 MB).
 * The box mirrors Pi's `Image`: `width - 2` columns, square-ish rows by default. One
 * extra cell each way absorbs callers' rounding, so a raster sized to its cells stays.
 * ponytail: synchronous (render is sync) and no EXIF rotation; a huge photo costs ~1 s
 * once per cache entry. Upgrade path: Pi's async `resizeImage` plus a transcript redraw.
 */
function fitToCells(data: string, source: Dimensions, width: number, options: RowOptions) {
	const cell = getCellDimensions();
	const cols = Math.max(1, Math.min(width - 2, options.maxWidthCells));
	const rows = options.maxHeightCells ?? Math.ceil((cols * cell.widthPx) / cell.heightPx);
	if (source.widthPx <= (cols + 1) * cell.widthPx && source.heightPx <= (rows + 1) * cell.heightPx)
		return undefined;
	const scale = Math.min(
		(cols * cell.widthPx) / source.widthPx,
		(rows * cell.heightPx) / source.heightPx,
	);
	const lib = loadPhoton();
	if (!lib) return undefined;
	let image: PhotonImage | undefined;
	let out: PhotonImage | undefined;
	try {
		image = lib.PhotonImage.new_from_byteslice(Buffer.from(data, "base64"));
		const w = Math.max(1, Math.round(source.widthPx * scale));
		const h = Math.max(1, Math.round(source.heightPx * scale));
		out = lib.resize(image, w, h, LANCZOS3);
		return Buffer.from(out.get_bytes()).toString("base64");
	} catch {
		// Undecodable source: show it unchanged and let Pi's Image fall back.
		return undefined;
	} finally {
		out?.free();
		image?.free();
	}
}

// Space between an image and its frame: columns left/right, rows above/below.
const PAD_X = 2;
const PAD_Y = 1;
/** Columns the frame adds around an image. */
export const FRAME_COLS = 2 + 2 * PAD_X;

/**
 * Box image rows in a dim rounded frame, like the `::card` cards, when it fits in
 * `width`. Kitty only: it draws without moving the cursor, so each row writes spaces
 * over the image cells to reach the right border. Spaces, not a cursor jump: a jump
 * leaves the cells unpainted, so a card background has a hole there and old text
 * shows through a transparent image. Kitty keeps an image when text is written
 * under it. iTerm2 draws from the last row with its own cursor movement, so it
 * stays unframed.
 */
export function frameImage(image: string[], width: number): string[] {
	// The columns Pi's Image actually drew, which can differ from the requested cap.
	const cols = Number(/[;,]c=(\d+)/.exec(image[0] ?? "")?.[1]);
	if (getCapabilities().images !== "kitty" || !(cols > 0)) return image;
	const seq = stashPayload(image[0] ?? "");
	if (cols + FRAME_COLS > width) return [seq, ...image.slice(1)];
	const pad = " ".repeat(PAD_X);
	const under = " ".repeat(cols);
	const side = `${FG_DIM}│${RST}`;
	const rule = "─".repeat(cols + 2 * PAD_X);
	const blank = `${side}${pad}${under}${pad}${side}`;
	// Markdown indents every row by its paddingX except image rows, so indent that one here.
	// ponytail: assumes Markdown spans its parent with equal paddingX on both sides (Pi's
	// transcript, and cards that pad their Markdown rather than their Box).
	const margin = " ".repeat(Math.max(0, ((process.stdout.columns ?? width) - width) >> 1));
	return [
		`${FG_DIM}╭${rule}╮${RST}`,
		...Array<string>(PAD_Y).fill(blank),
		...image.map((_row, i) =>
			i === 0 ? `${margin}${side}${pad}${seq}${under}${pad}${side}` : blank,
		),
		...Array<string>(PAD_Y).fill(blank),
		`${FG_DIM}╰${rule}╯${RST}`,
	];
}

// Kitty payloads stay out of the Markdown text: marked scans each paragraph with
// backtracking regexes, and a photo's base64 (hundreds of KB) overflowed V8's stack there.
// The placeholder keeps the controls (`c=`, `r=`), so Pi lays the row out as an image row.
const payloads = new Map<string, string>();
// Above the frame caches combined (image 16, math 32, Mermaid 16): a cached frame finds its payload.
const MAX_PAYLOADS = 128;
const PLACEHOLDER = /\x1b_G[^;\x1b]*,pix=\d+;\x1b\\/g;

/** A short stand-in for a Kitty sequence; the same sequence always gets the same one. */
export function stashPayload(seq: string): string {
	const controls = /^\x1b_G([^;\x1b]*);/.exec(seq)?.[1];
	if (controls === undefined) return seq;
	const key = `\x1b_G${controls},pix=${seq.length};\x1b\\`;
	payloads.delete(key);
	payloads.set(key, seq);
	if (payloads.size > MAX_PAYLOADS) payloads.delete(payloads.keys().next().value ?? "");
	return key;
}

/** Lines with each placeholder swapped back for its sequence; an evicted one draws nothing. */
export function restorePayloads(lines: readonly string[]): readonly string[] {
	if (!lines.some((line) => line.includes(",pix="))) return lines;
	return lines.map((line) => line.replace(PLACEHOLDER, (key) => payloads.get(key) ?? ""));
}

/** Restore stashed payloads after Pi's Markdown has lexed and laid out the placeholders. */
export function patchImagePayloads(): void {
	const restored = new WeakMap<readonly string[], readonly string[]>();
	wrapMethod(
		Markdown.prototype,
		"render",
		(native) =>
			function renderWithPayloads(this: object, width: number): readonly string[] {
				const lines: readonly string[] = native.call(this, width);
				// Pi returns the same array while its render cache holds: restore it once.
				const hit = restored.get(lines);
				if (hit) return hit;
				const out = restorePayloads(lines);
				restored.set(lines, out);
				return out;
			},
	);
}
