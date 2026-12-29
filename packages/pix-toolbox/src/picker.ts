/**
 * The /pix → Tools picker: state setup, rendering, and key handling.
 */

import { icon } from "@xynogen/pix-pretty/icon-catalog";
import {
	keyGuides,
	ModalPager,
	modalOverlayOptions,
	modalWidth,
	renderModal,
} from "@xynogen/pix-pretty/modal-frame";
import { padIcon } from "@xynogen/pix-pretty/render-row";
import {
	fuzzyFilter,
	Key,
	type KeybindingsManager,
	matchesKey,
	type SelectItem,
	SelectList,
	type Theme,
	type TUI,
	visibleWidth,
} from "@xynogen/pix-pretty/tui";
import { ALWAYS_ON_TOOLS } from "@xynogen/pix-runtime/always-on";
import type { ExtensionAPI, ExtensionContext } from "@xynogen/pix-runtime/host";
import { ListFilter } from "@xynogen/pix-runtime/list-filter";
import { isSubTabKey, renderSubTabBar, renderTabRule } from "@xynogen/pix-runtime/tab-bar";
import {
	buildRows,
	canDefer,
	nextState,
	type ToggleOps,
	type ToolRow,
	type ToolState,
	toggleTool,
	toolKind,
} from "./rows.ts";

const accent = "accent";
const TABS = ["Tools", "MCP"] as const;

type Look = Record<ToolState, { mark: string; color: "success" | "accent" | "warning" }>;

interface Picker {
	readonly tui: TUI;
	readonly theme: Theme;
	readonly keybindings: KeybindingsManager;
	readonly done: (r: null) => void;
	readonly ops: ToggleOps;
	readonly look: Look;
	readonly rows: ToolRow[];
	readonly alwaysOnCount: number;
	readonly byValue: Map<string, ToolRow>;
	readonly list: SelectList;
	/** The same object as `list`, typed for its internal fields. */
	readonly internal: {
		items: SelectItem[];
		filteredItems: SelectItem[];
		selectedIndex: number;
	};
	readonly search: ListFilter;
	readonly pager: ModalPager;
	tab: (typeof TABS)[number];
	statusText: string;
}

function labelFor(theme: Theme, ops: ToggleOps, look: Look, r: ToolRow): string {
	const s = ALWAYS_ON_TOOLS.has(r.name) ? "enabled" : ops.stateOf(r.name);
	const { mark, color } = look[s];
	const name = s === "enabled" ? theme.fg("success", r.name) : theme.fg("muted", r.name);
	const kindIcon = icon(
		ALWAYS_ON_TOOLS.has(r.name) ? "lock" : canDefer(r) ? "status.pending" : "audio.play",
	);
	return `${theme.fg(canDefer(r) ? "accent" : "dim", padIcon(kindIcon, 3))} ${theme.fg(color, mark)} ${name}`;
}

function descFor(theme: Theme, ops: ToggleOps, look: Look, r: ToolRow): string {
	const s = ALWAYS_ON_TOOLS.has(r.name) ? "enabled" : ops.stateOf(r.name);
	const kind = toolKind(r);
	const tag = theme.fg(look[s].color, (kind === "always-on" ? "fixed on" : s).padEnd(8));
	return `${theme.fg(kind === "deferrable" ? "accent" : "dim", kind.padEnd(10))} ${tag} ${theme.fg("muted", "·")} ${theme.fg("dim", r.description || "(no description)")}`;
}

function createPicker(
	pi: ExtensionAPI,
	ops: ToggleOps,
	tui: TUI,
	theme: Theme,
	keybindings: KeybindingsManager,
	done: (r: null) => void,
): Picker {
	// Marker + color per state. The text tag keeps state readable without color.
	const look: Look = {
		enabled: { mark: icon("status.ok"), color: "success" },
		deferred: { mark: "~", color: "accent" },
		disabled: { mark: "#", color: "warning" },
	};

	let rows: ToolRow[];
	try {
		rows = buildRows(pi.getAllTools() ?? [], ops.stateOf);
	} catch {
		rows = [];
	}
	const alwaysOnCount = (pi.getAllTools() ?? []).filter((tool) =>
		ALWAYS_ON_TOOLS.has(tool.name),
	).length;
	const byValue = new Map<string, ToolRow>();
	const toItem = (r: ToolRow): SelectItem => {
		byValue.set(r.name, r);
		return {
			value: r.name,
			label: labelFor(theme, ops, look, r),
			description: descFor(theme, ops, look, r),
		};
	};

	const allItems = rows.map(toItem);
	const widest = allItems.reduce((w, it) => Math.max(w, visibleWidth(it.label)), 0);

	const list = new SelectList(
		allItems,
		Math.max(1, allItems.length),
		{
			selectedPrefix: (t: string) => theme.fg(accent, t),
			selectedText: (t: string) => theme.fg(accent, t),
			description: (t: string) => t,
			scrollInfo: (t: string) => theme.fg("muted", t),
			noMatch: (t: string) => theme.fg("warning", t),
		},
		{
			minPrimaryColumnWidth: widest + 2,
			maxPrimaryColumnWidth: widest + 2,
		},
	);

	// SAFETY: SelectList exposes these stable fields internally for label refreshes.
	const internal = list as unknown as Picker["internal"];

	return {
		tui,
		theme,
		keybindings,
		done,
		ops,
		look,
		rows,
		alwaysOnCount,
		byValue,
		list,
		internal,
		search: new ListFilter(),
		pager: new ModalPager(),
		tab: "Tools",
		statusText: "",
	};
}

const inTab = (p: Picker, it: SelectItem): boolean =>
	(p.byValue.get(it.value)?.mcp === true) === (p.tab === "MCP");

// ─── Rendering ──────────────────────────────────────────────────────────────

function tabLabel(p: Picker, name: (typeof TABS)[number]): string {
	const n = p.rows.filter((r) => r.mcp === (name === "MCP")).length;
	return name === "Tools"
		? `Tools (${n - p.alwaysOnCount} adjustable + ${p.alwaysOnCount} always-on)`
		: `MCP (${n})`;
}

/** Sub-tabs (`` ` ``), like every /pix panel: `tab` belongs to the /pix tab bar. */
function tabBar(p: Picker, width: number): string[] {
	const labels = TABS.map((name) => tabLabel(p, name));
	return [
		renderSubTabBar(labels, tabLabel(p, p.tab), p.theme, width),
		renderTabRule(p.theme, width),
	];
}

function renderFooter(p: Picker): string[] {
	const { theme, search } = p;
	const footer = p.statusText ? ["", p.statusText] : [""];
	const selected = p.list.getSelectedItem();
	const row = selected && p.byValue.get(selected.value);
	const fixed = row && ALWAYS_ON_TOOLS.has(row.name);
	footer.push(
		row
			? theme.fg(
					"dim",
					fixed
						? "Always-on · fixed enabled; cannot disable or defer"
						: canDefer(row)
							? "Deferrable · enabled / deferred / disabled; tool_search can load it"
							: "Direct · enabled / disabled only; not discoverable by tool_search",
				)
			: "",
	);
	footer.push(
		keyGuides(
			theme,
			search.typing
				? search.guides()
				: [
						["↑↓", "move"] as const,
						...(fixed || !row
							? []
							: [
									["space/enter", "change"] as const,
									["ctrl+e", "enable"] as const,
									...(canDefer(row) ? [["ctrl+f", "defer"] as const] : []),
									["ctrl+d", "disable"] as const,
								]),
						["`", "sub-tab"] as const,
						...search.guides(),
						["←→/PgUp/PgDn", "inspect"] as const,
						["esc", "close"] as const,
					],
		),
	);
	return footer;
}

function renderPicker(p: Picker, w: number) {
	const { theme, pager, search, list, internal } = p;
	const mw = modalWidth(w);
	const inner = mw - 4; // CHROME = 2 border + 2 padding
	const shown = internal.filteredItems.length;
	// maxVisible = all items, so list line i is filteredItems[i].
	const body = shown ? list.render(inner) : [search.noMatch(theme)];
	const selLine = internal.selectedIndex;
	const footer = renderFooter(p);
	return renderModal(p.tui, theme, pager, {
		width: mw,
		header: [
			theme.fg(accent, theme.bold(`${icon("tools")}  Toolbox`)),
			...tabBar(p, inner),
			search.line(theme, inner, shown, internal.items.filter((it) => inTab(p, it)).length),
			"",
		],
		body,
		selectedBodyRange: pager.selectedRange({ start: selLine, end: selLine + 1 }),
		footer,
	});
}

// ─── Input ──────────────────────────────────────────────────────────────────

function refreshLabels(p: Picker): void {
	for (const it of p.internal.items) {
		const r = p.byValue.get(it.value);
		if (!r) continue;
		it.label = labelFor(p.theme, p.ops, p.look, r);
		it.description = descFor(p.theme, p.ops, p.look, r);
	}
	p.list.invalidate();
	p.tui.requestRender?.();
}

function setSelected(p: Picker, next: ToolState | "cycle"): void {
	const sel = p.list.getSelectedItem();
	const row = sel && p.byValue.get(sel.value);
	if (!row) return;
	const target = next === "cycle" ? nextState(row, p.ops.stateOf(row.name)) : next;
	p.statusText = p.theme.fg("dim", toggleTool(target, row.name, p.rows, p.ops));
	refreshLabels(p);
}

function applyFilter(p: Picker, q: string): void {
	const query = q.trim();
	const items = p.internal.items.filter((it) => inTab(p, it));
	p.internal.filteredItems =
		query.length === 0
			? items
			: fuzzyFilter(items, query, (it: SelectItem) => `${it.value} ${it.description ?? ""}`);
	p.internal.selectedIndex = 0;
	p.list.invalidate();
}

function switchTab(p: Picker): void {
	p.tab = TABS[(TABS.indexOf(p.tab) + 1) % TABS.length] ?? "Tools";
	p.statusText = "";
	applyFilter(p, p.search.query);
	p.pager.followSelection();
}

function handlePickerInput(p: Picker, data: string): void {
	const { tui, keybindings, search, pager, list } = p;
	if (pager.handleInput(data, keybindings, true)) {
		tui.requestRender?.();
		return;
	}
	const nav =
		keybindings.matches(data, "tui.select.up") || keybindings.matches(data, "tui.select.down");
	if (search.typing && !nav) {
		search.handleInput(data);
		applyFilter(p, search.query);
		pager.followSelection();
	} else if (nav) {
		list.handleInput?.(data);
		pager.followSelection();
	} else if (keybindings.matches(data, "tui.select.cancel")) {
		if (!search.clear()) {
			p.done(null);
			return;
		}
		applyFilter(p, "");
	} else if (matchesKey(data, "/")) {
		search.open();
	} else if (isSubTabKey(data)) {
		switchTab(p);
	} else if (matchesKey(data, Key.space) || keybindings.matches(data, "tui.select.confirm")) {
		setSelected(p, "cycle");
	} else if (matchesKey(data, Key.ctrl("e"))) {
		setSelected(p, "enabled");
	} else if (matchesKey(data, Key.ctrl("f"))) {
		setSelected(p, "deferred");
	} else if (matchesKey(data, Key.ctrl("d"))) {
		setSelected(p, "disabled");
	}
	list.invalidate();
	tui.requestRender?.();
}

export async function showToolPicker(
	ctx: Pick<ExtensionContext, "ui">,
	pi: ExtensionAPI,
	ops: ToggleOps,
): Promise<void> {
	await ctx.ui.custom<null>(
		(tui: TUI, theme: Theme, keybindings: KeybindingsManager, done: (r: null) => void) => {
			const picker = createPicker(pi, ops, tui, theme, keybindings, done);
			applyFilter(picker, "");
			picker.list.onSelect = () => done(null);
			picker.list.onCancel = () => done(null);
			return {
				render: (w: number) => renderPicker(picker, w),
				invalidate() {
					picker.list.invalidate();
				},
				handleInput: (data: string) => handlePickerInput(picker, data),
			};
		},
		{ overlay: true, overlayOptions: modalOverlayOptions() },
	);
}
