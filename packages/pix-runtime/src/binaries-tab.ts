/**
 * binaries-tab.ts — the `/pix` Binaries tab: every catalogued binary, where it
 * resolved from, its version, and controls to install / set / clear a path.
 *
 * Pure view-controller over `binaries/*`; pix-command.ts owns the frame + tabs.
 */

import { Input, matchesKey, truncateToWidth, visibleWidth } from "@earendil-works/pi-tui";
import { ensureTool, type ToolStatus } from "./binaries/ensure.ts";
import { listTools, type ToolLookup, toolVersion } from "./binaries/resolve.ts";
import { readBinaryStore, setBinaryChoice, syncBinaryStore } from "./binaries/store.ts";
import { getErrorMessage } from "./errors.ts";
import { type IconKey, icon } from "./icon-catalog.ts";
import { ListFilter } from "./list-filter.ts";

export interface TabTheme {
	fg(color: string, text: string): string;
	bold(text: string): string;
}

interface BinariesTabOptions {
	env: NodeJS.ProcessEnv;
	theme: TabTheme;
	requestRender(): void;
}

interface TabView {
	header: string[];
	body: string[];
	selectedBodyLine?: number;
	/** Fixed context lines between the list and the keys: selected row, then the store file. */
	info: string[];
	/** Key/action guide pairs. */
	footer: Array<[string, string]>;
}

const STATE_ICON: Record<ToolLookup["state"], IconKey> = {
	ok: "status.ok",
	missing: "status.error",
	broken: "status.warn",
	unsupported: "status.pending",
};
const STATE_COLOR: Record<ToolLookup["state"], string> = {
	ok: "success",
	missing: "error",
	broken: "warning",
	unsupported: "muted",
};

function describeStatus(s: ToolStatus): { text: string; color: string } {
	if (s.kind === "downloading")
		return {
			text: `downloading ${s.name} ${s.version}${s.size ? ` (${s.size})` : ""} from ${s.url}`,
			color: "accent",
		};
	if (s.kind === "installed")
		return {
			text: `installed ${s.name} ${s.version} → ${s.path}${s.verified ? " (sha256 verified)" : ""}`,
			color: "success",
		};
	return { text: `${s.name}: ${s.error}${s.hint ? ` — install: ${s.hint}` : ""}`, color: "error" };
}

/**
 * Shorten a path to `max` columns, keeping both ends (`C:\Program…\bash.exe`):
 * the root says where it lives, the tail says what it is.
 */
export function middleTruncate(text: string, max: number): string {
	if (text.length <= max) return text;
	if (max <= 1) return "…".slice(0, max);
	const tail = Math.ceil((max - 1) * 0.6);
	const head = max - 1 - tail;
	return `${text.slice(0, head)}…${text.slice(text.length - tail)}`;
}

/** Rows needed on this OS first (alphabetical), then other-platform entries. */
function ordered(rows: ToolLookup[]): ToolLookup[] {
	const here = rows.filter((r) => r.state !== "unsupported");
	const other = rows.filter((r) => r.state === "unsupported");
	return [...here, ...other];
}

interface TabState {
	opts: BinariesTabOptions;
	rows: ToolLookup[];
	selected: number;
	status?: { text: string; color: string };
	storeError?: string;
	storePath: string;
	versions: Map<string, string | null>;
	installing: Set<string>;
	editor?: { name: string; input: Input };
	/** Name/used-by filter. */
	filter: ListFilter;
}

interface NavKeys {
	up: boolean;
	down: boolean;
	enter: boolean;
}

/** Rows that match the filter, in display order. */
function shown(s: TabState): ToolLookup[] {
	return s.rows.filter((r) => s.filter.matches(r.name, ...r.usedBy));
}

function refresh(s: TabState): void {
	const { env } = s.opts;
	const store = syncBinaryStore(env);
	s.storeError = store.error;
	s.storePath = store.path;
	s.rows = ordered(listTools({ env, store: readBinaryStore(env) }));
	s.selected = Math.min(s.selected, Math.max(0, shown(s).length - 1));
	for (const row of s.rows) {
		const key = `${row.name}\0${row.path ?? ""}`;
		if (row.state !== "ok" || !row.path || s.versions.has(key)) continue;
		s.versions.set(key, null);
		void toolVersion(row.name, row.path).then((v) => {
			s.versions.set(key, v ?? "");
			s.opts.requestRender();
		});
	}
}

// ── Actions ──────────────────────────────────────────────────────────────────

function install(s: TabState, row: ToolLookup): void {
	if (s.installing.has(row.name)) return;
	s.installing.add(row.name);
	void ensureTool(row.name, {
		env: s.opts.env,
		onStatus: (status) => {
			s.status = describeStatus(status);
			s.opts.requestRender();
		},
	})
		.catch((err: unknown) => {
			if (s.status?.color !== "error") s.status = { text: getErrorMessage(err), color: "error" };
		})
		.finally(() => {
			s.installing.delete(row.name);
			refresh(s);
			s.opts.requestRender();
		});
}

function save(s: TabState, name: string, value: string | null): void {
	try {
		setBinaryChoice(name, value, s.opts.env);
		s.status = value
			? { text: `${name} → ${value} (saved to binary.json)`, color: "success" }
			: { text: `${name} → automatic (saved to binary.json)`, color: "success" };
	} catch (err) {
		s.status = { text: getErrorMessage(err), color: "error" };
	}
	refresh(s);
}

// ── Input ────────────────────────────────────────────────────────────────────

function openEditor(s: TabState, row: ToolLookup): void {
	const input = new Input({ prompt: `${row.name} path: ` });
	input.focused = true;
	// setValue keeps the cursor at 0; paste the prefill as typed text so the
	// cursor sits at the end and ctrl+u clears the whole value.
	const prefill = row.choice ?? row.path ?? "";
	if (prefill) input.handleInput(`\x1b[200~${prefill}\x1b[201~`);
	input.onSubmit = (value) => {
		s.editor = undefined;
		save(s, row.name, value.trim() ? value : null);
		s.opts.requestRender();
	};
	input.onEscape = () => {
		s.editor = undefined;
		s.opts.requestRender();
	};
	s.editor = { name: row.name, input };
}

function handleKey(s: TabState, data: string, keys: NavKeys): boolean {
	if (s.editor) {
		s.editor.input.handleInput(data);
		return true;
	}
	const count = Math.max(1, shown(s).length);
	if (s.filter.typing && !keys.up && !keys.down) {
		s.filter.handleInput(data);
		s.selected = Math.min(s.selected, Math.max(0, shown(s).length - 1));
		return true;
	}
	// Other-platform rows are read-only: the cursor reaches them, the actions do not.
	const candidate = shown(s)[s.selected];
	const row = candidate?.state === "unsupported" ? undefined : candidate;
	// Moving on dismisses the last action's status so the detail line tracks the cursor.
	if (keys.up) {
		s.selected = (s.selected - 1 + count) % count;
		s.status = undefined;
	} else if (keys.down) {
		s.selected = (s.selected + 1) % count;
		s.status = undefined;
	} else if (keys.enter && row) {
		if (row.downloadable && row.state === "missing") install(s, row);
		else {
			refresh(s);
			s.status = { text: `re-checked ${row.name}`, color: "muted" };
		}
	} else if (matchesKey(data, "e") && row) {
		openEditor(s, row);
	} else if (matchesKey(data, "/")) {
		s.filter.open();
		s.selected = 0;
	} else if (matchesKey(data, "d") && row) save(s, row.name, null);
	else if (matchesKey(data, "r")) {
		s.versions.clear();
		refresh(s);
		s.status = { text: "re-checked all binaries", color: "muted" };
	} else return false;
	return true;
}

// ── Rendering ────────────────────────────────────────────────────────────────

/** Column widths shared by every row. */
interface RowLayout {
	inner: number;
	nameW: number;
	iconW: number;
}

function rowDetail(s: TabState, row: ToolLookup, { inner, nameW, iconW }: RowLayout): string {
	const { theme } = s.opts;
	if (row.state === "ok") {
		const version = s.versions.get(`${row.name}\0${row.path ?? ""}`);
		const meta = [row.source === "user" ? "binary.json" : row.source, version || undefined]
			.filter(Boolean)
			.join(" · ");
		// Path gets what the metadata leaves; metadata is clipped last.
		const tag = ` · ${meta}`;
		const lead = 2 + iconW + 1 + nameW + 2; // cursor, glyph, name, gap
		const room = inner - lead;
		const pathRoom = Math.max(12, room - Math.min(tag.length, Math.max(0, room - 12)));
		return `${theme.fg("muted", middleTruncate(row.path ?? "", pathRoom))}${theme.fg("dim", tag)}`;
	}
	if (row.state === "broken") {
		return row.error
			? theme.fg("warning", "blocked: binary.json is invalid")
			: `${theme.fg("warning", `${row.choice} not found`)}${theme.fg("dim", " · binary.json")}`;
	}
	if (s.installing.has(row.name)) return theme.fg("accent", "installing…");
	if (row.optional && row.state === "missing") return theme.fg("dim", `optional · ${row.hint}`);
	if (row.state === "missing") {
		return row.downloadable
			? `${theme.fg("error", "missing")}${theme.fg("dim", " · ")}${theme.fg("accent", "enter to install")}`
			: `${theme.fg("error", "missing")}${theme.fg("muted", ` · ${row.hint}`)}`;
	}
	return theme.fg("dim", row.hint);
}

function rowLine(s: TabState, row: ToolLookup, sel: boolean, layout: RowLayout): string {
	const { theme } = s.opts;
	const { inner, nameW, iconW } = layout;
	const cursor = sel ? theme.fg("accent", icon("cursor")) : " ";
	const soft = row.optional && row.state === "missing";
	// Color = priority: red/yellow rows need action, healthy rows read plain,
	// optional and other-platform rows recede.
	const quiet = soft || row.state === "unsupported";
	const glyph = quiet
		? theme.fg("dim", icon("status.pending"))
		: theme.fg(STATE_COLOR[row.state], icon(STATE_ICON[row.state]));
	const nameColor = sel
		? "accent"
		: quiet
			? "dim"
			: row.state === "ok"
				? "text"
				: STATE_COLOR[row.state];
	const name = theme.fg(nameColor, row.name.padEnd(nameW));
	const detail = rowDetail(s, row, layout);
	const line = `${cursor} ${glyph}${" ".repeat(iconW - visibleWidth(glyph))} ${name}  ${detail}`;
	return visibleWidth(line) > inner ? truncateToWidth(line, inner, "…") : line;
}

function renderRows(
	s: TabState,
	list: ToolLookup[],
	layout: RowLayout,
): Pick<TabView, "body" | "selectedBodyLine"> {
	const body: string[] = [];
	let selectedBodyLine: number | undefined;
	let otherHeader = false;
	for (let i = 0; i < list.length; i++) {
		const row = list[i] as ToolLookup;
		if (row.state === "unsupported" && !otherHeader) {
			otherHeader = true;
			body.push("", s.opts.theme.fg("dim", "  Other platforms (not used here)"));
		}
		const sel = i === s.selected;
		if (sel) selectedBodyLine = body.length;
		body.push(rowLine(s, row, sel, layout));
	}
	return { body, selectedBodyLine };
}

/** The detail line (editor › action status › selected row), then the store file. */
function infoLines(s: TabState, current: ToolLookup | undefined, inner: number): string[] {
	const { theme } = s.opts;
	// The detail line is always one row so the list never shifts as the cursor moves.
	const info: string[] = [];
	if (s.editor) info.push(s.editor.input.render(Math.max(10, inner))[0] ?? "");
	else if (s.status)
		info.push(theme.fg(s.status.color, truncateToWidth(s.status.text, inner, "…")));
	else if (current) {
		const users = current.usedBy.join(", ") || "binary.json";
		const other = current.state === "unsupported" ? " · not used on this OS" : "";
		info.push(
			truncateToWidth(
				`${theme.fg("text", current.name)} ${theme.fg("muted", `used by ${users}${other}`)}`,
				inner,
				"…",
			),
		);
	} else info.push("");
	if (s.storeError)
		info.push(theme.fg("error", `binary.json is invalid: ${s.storeError} — fix ${s.storePath}`));
	else {
		// Keep the file name (binary.json) visible: shorten the path's middle.
		const tail = " · unset = automatic";
		const text = `${middleTruncate(s.storePath, Math.max(12, inner - tail.length))}${tail}`;
		info.push(theme.fg("dim", truncateToWidth(text, inner, "…")));
	}
	return info;
}

function footerGuides(s: TabState): TabView["footer"] {
	if (s.editor)
		return [
			["enter", "save (empty = automatic)"],
			["esc", "cancel"],
		];
	if (s.filter.typing) return s.filter.guides();
	return [
		["enter", "install/re-check"],
		...s.filter.guides(),
		["e", "set path"],
		["d", "automatic"],
		["r", "refresh"],
	];
}

function renderView(s: TabState, width: number): TabView {
	const layout: RowLayout = {
		nameW: Math.max(6, ...s.rows.map((r) => r.name.length)),
		iconW: Math.max(2, ...Object.values(STATE_ICON).map((key) => visibleWidth(icon(key)))),
		// Frame border + padding take 4 columns; every row must fit on one line.
		inner: Math.max(20, width - 4),
	};
	const list = shown(s);
	const { body, selectedBodyLine } = renderRows(s, list, layout);
	// CLI layout: search above the list; context (selected row, file) below it, next to the keys.
	const header = [s.filter.line(s.opts.theme, layout.inner, list.length, s.rows.length)];
	const info = infoLines(s, list[s.selected], layout.inner);
	if (list.length === 0) body.push(s.filter.noMatch(s.opts.theme));
	return { header, body, selectedBodyLine, info, footer: footerGuides(s) };
}

function summaryLine(r: ToolLookup): string {
	const where =
		r.state === "ok"
			? `${r.path} (${r.source})`
			: r.state === "broken"
				? (r.error ?? `${r.choice} (broken)`)
				: r.state;
	return `  ${r.name}: ${where}`;
}

export function createBinariesTab(opts: BinariesTabOptions) {
	const s: TabState = {
		opts,
		rows: [],
		selected: 0,
		storePath: "",
		versions: new Map(),
		installing: new Set(),
		filter: new ListFilter(),
	};

	refresh(s);

	return {
		/** True while the path editor or the filter owns the keyboard (esc/tab must not leave the tab). */
		get editing(): boolean {
			return s.editor !== undefined || s.filter.typing;
		},

		/** True while the path editor is open. It keeps ↑↓ for itself. */
		get editingPath(): boolean {
			return s.editor !== undefined;
		},

		refresh: () => refresh(s),

		/** Esc with a kept filter clears it before it closes the overlay. True when it cleared one. */
		clearFilter(): boolean {
			if (!s.filter.clear()) return false;
			s.selected = 0;
			return true;
		},

		handleInput: (data: string, keys: NavKeys): boolean => handleKey(s, data, keys),

		view: (width: number): TabView => renderView(s, width),

		/** Plain-text block for headless `/pix`. */
		summary: (): string[] => s.rows.map(summaryLine),
	};
}

export type BinariesTab = ReturnType<typeof createBinariesTab>;
