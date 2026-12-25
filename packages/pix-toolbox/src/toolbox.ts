/**
 * toolbox.ts — Tools tab in /pix for user-driven tool gating
 *
 * Registers the /pix → Tools picker (`/pix tools` opens it directly) listing every
 * registered tool (built-in and MCP). Each tool has one of three states:
 *   enabled  — declared in the system prompt (pi.setActiveTools)
 *   deferred — not declared; tool_search loads it on demand (deferred exposure only)
 *   disabled — not declared and blocked, even through tool_search or codemode
 */

import { icon } from "@xynogen/pix-pretty/icon-catalog";
import {
	frameModal,
	MIN_MODAL_HEIGHT,
	ModalPager,
	modalOverlayOptions,
	modalWidth,
	terminalModalHeight,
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
import { registerPackageSettings } from "@xynogen/pix-runtime";
import { config, pixRuntime, updateConfig } from "@xynogen/pix-runtime/config";
import { createHash } from "@xynogen/pix-runtime/crypto";
import type { ExtensionAPI, ExtensionContext, ToolInfo } from "@xynogen/pix-runtime/host";
import { ListFilter } from "@xynogen/pix-runtime/list-filter";
import { once } from "@xynogen/pix-runtime/once";
import { toolboxSection } from "@xynogen/pix-runtime/sections";
import { isSubTabKey, renderSubTabBar, renderTabRule } from "@xynogen/pix-runtime/tab-bar";

// ─── Constants ──────────────────────────────────────────────────────────────

/** Always-on tools stay visible but read-only. Keep in sync with pix-core `ALWAYS_ON_TOOLS`. */
export const ALWAYS_ON_TOOLS: ReadonlySet<string> = new Set([
	"read",
	"bash",
	"edit",
	"write",
	"tool_search",
	"codemode",
	"read_skills",
]);

// ─── Types ──────────────────────────────────────────────────────────────────

export interface ToolRow {
	name: string;
	description: string;
	mcp: boolean;
	source?: string;
	exposure?: string;
}

export type ToolState = "enabled" | "deferred" | "disabled";
export const TOOL_STATES: readonly ToolState[] = ["enabled", "deferred", "disabled"];

/** Callbacks for toggleTool / renderList — test seam. */
export interface ToggleOps {
	stateOf: (name: string) => ToolState;
	/** Returns false when the tool is already in that state. */
	setState: (name: string, state: ToolState) => boolean;
}

/** Only tools registered with `deferred` exposure can be found by tool_search. */
export const canDefer = (row: ToolRow): boolean =>
	!ALWAYS_ON_TOOLS.has(row.name) && row.exposure === "deferred";
const toolKind = (row: ToolRow): "always-on" | "direct" | "deferrable" =>
	ALWAYS_ON_TOOLS.has(row.name) ? "always-on" : canDefer(row) ? "deferrable" : "direct";

/** Next state for the space key. Skips `deferred` when the tool cannot be deferred. */
export function nextState(row: ToolRow, current: ToolState): ToolState {
	if (ALWAYS_ON_TOOLS.has(row.name)) return "enabled";
	const states = TOOL_STATES.filter((s) => s !== "deferred" || canDefer(row));
	return states[(states.indexOf(current) + 1) % states.length] ?? "enabled";
}

// ─── Helpers ────────────────────────────────────────────────────────────────

function isMcpTool(info: ToolInfo): boolean {
	return /mcp/i.test(info.sourceInfo?.source ?? "");
}

const KIND_ORDER = ["always-on", "direct", "deferrable"] as const;

/**
 * Normal tools first, MCP tools last. Group always-on, direct, then deferrable, then sort
 * by live state and name. Loading a deferrable tool does not make its registration direct.
 */
export function buildRows(tools: ToolInfo[], stateOf?: (name: string) => ToolState): ToolRow[] {
	const rows = tools.map((t) => ({
		name: t.name,
		description: firstSentence(t.description ?? ""),
		mcp: isMcpTool(t),
		source: t.sourceInfo?.source,
		exposure: t.exposure ?? "direct",
	}));
	const rank = (r: ToolRow): number =>
		TOOL_STATES.indexOf(stateOf?.(r.name) ?? (r.exposure === "deferred" ? "deferred" : "enabled"));
	return rows.sort(
		(a, b) =>
			Number(a.mcp) - Number(b.mcp) ||
			KIND_ORDER.indexOf(toolKind(a)) - KIND_ORDER.indexOf(toolKind(b)) ||
			rank(a) - rank(b) ||
			a.name.localeCompare(b.name),
	);
}

const firstSentence = (desc: string): string => {
	const clean = (desc ?? "").replace(/\s+/g, " ").trim();
	const m = clean.match(/^.*?[.!?](?=\s|$)/);
	return (m ? m[0] : clean).slice(0, 120);
};

const DONE: Record<ToolState, string> = {
	enabled: "now in the prompt",
	deferred: "tool_search loads it on demand",
	disabled: "blocked",
};

export function toggleTool(
	state: ToolState,
	name: string,
	rows: ToolRow[],
	ops: ToggleOps,
): string {
	const row = rows.find((r) => r.name === name);
	if (!row) return `Unknown tool "${name}".`;
	if (ALWAYS_ON_TOOLS.has(name)) return `${name} is always on.`;
	if (state === "deferred" && !canDefer(row))
		return `${name} has direct exposure. tool_search cannot find it, so it cannot be deferred.`;
	if (!ops.setState(name, state)) return `${name} is already ${state}.`;
	return `${name} ${state} — ${DONE[state]}.`;
}

// ─── Persistence ───────────────────────────────────────────────────────────

/**
 * Persisted gate state. Only changes from the default are saved, so a newly
 * installed tool keeps its default (direct → enabled, deferred → deferred).
 * `disabledTools` holds tools the user disabled. `loadedTools` holds deferred
 * tools the user enabled, so they are declared on every session start.
 * `enabledTools` is the legacy form (an allow-list that hid every tool
 * installed later); it is read once and migrated on the next write.
 */
interface ToolboxState {
	disabledTools?: string[];
	loadedTools?: string[];
	enabledTools?: string[];
}

const isStringArray = (v: unknown): v is string[] =>
	Array.isArray(v) && v.every((x) => typeof x === "string");

/**
 * MCP codemode tools are named as JS identifiers now (`mcp__my-srv__a-b` → `mcp__my_srv__a_b`).
 * Map saved names to that form so a disabled tool stays disabled. When `known` lacks that form,
 * the tool collided or passed 64 chars and carries a hash suffix. Rebuild it from the old name.
 * Keep in sync with pix-mcp `codemodeToolName` (packages cannot import each other).
 */
export function migrateToolName(name: string, known?: ReadonlySet<string>): string {
	if (!name.startsWith("mcp__")) return name;
	const plain = name.replace(/[^A-Za-z0-9_]/g, "_");
	if (!known || known.has(plain)) return plain;
	// Server and tool names can both hold `__`, so try every split. Only a known name matches.
	for (let split = name.indexOf("__", 5); split >= 0; split = name.indexOf("__", split + 1)) {
		const key = `${name.slice(5, split)}\0${name.slice(split + 2)}`;
		const hash = createHash("sha256").update(key).digest("hex").slice(0, 8);
		const hashed = `${plain.slice(0, 64 - hash.length - 1)}_${hash}`;
		if (known.has(hashed)) return hashed;
	}
	return plain;
}

/**
 * Disabled tool names from a saved state, or undefined when it holds none.
 * A legacy allow-list maps to "every known tool not in it", minus always-on tools.
 */
export function disabledFromState(raw: unknown, allNames: string[]): string[] | undefined {
	const state = raw as ToolboxState | undefined;
	if (isStringArray(state?.disabledTools)) {
		const known = new Set(allNames);
		return state.disabledTools
			.map((n) => migrateToolName(n, known))
			.filter((n) => !ALWAYS_ON_TOOLS.has(n));
	}
	if (isStringArray(state?.enabledTools)) {
		const enabled = new Set(state.enabledTools);
		return allNames.filter((n) => !enabled.has(n) && !ALWAYS_ON_TOOLS.has(n));
	}
	return undefined;
}

/** Deferred tool names the user chose to load on every session start. */
export function loadedFromState(raw: unknown, allNames: string[] = []): string[] {
	const loaded = (raw as ToolboxState | undefined)?.loadedTools;
	const known = new Set(allNames);
	return isStringArray(loaded) ? loaded.map((n) => migrateToolName(n, known)) : [];
}

const exposureOf = (tool: ToolInfo): string => tool.exposure ?? "direct";

// ─── State ──────────────────────────────────────────────────────────────────

function createState(pi: ExtensionAPI) {
	let disabledTools = new Set<string>();
	let loadedTools = new Set<string>();
	let initialized = false;

	function isDeferred(name: string): boolean {
		try {
			const tool = pi.getAllTools().find((t) => t.name === name);
			return tool ? exposureOf(tool) === "deferred" : false;
		} catch {
			return false;
		}
	}

	function allNames(): string[] {
		try {
			return (pi.getAllTools() ?? []).map((t) => t.name);
		} catch (err) {
			console.warn("toolbox: getAllTools failed:", err);
			return [];
		}
	}

	function persist(): void {
		const data: ToolboxState = { disabledTools: [...disabledTools].sort() };
		if (loadedTools.size) data.loadedTools = [...loadedTools].sort();
		// Write to session so state survives branch navigation within a session
		try {
			pi.appendEntry<ToolboxState>("toolbox-config", data);
		} catch (err) {
			console.warn("toolbox: persist failed:", err);
		}
		// Write to disk so state survives across completely new sessions
		void updateConfig(toolboxSection, { ...data, loadedTools: data.loadedTools ?? [] })
			.then((change) => {
				if (
					!change &&
					JSON.stringify(config(toolboxSection).disabledTools) !==
						JSON.stringify(data.disabledTools)
				)
					pi.sendMessage({
						customType: "toolbox-error",
						content: "Failed to save toolbox settings to pix.json",
						display: true,
					});
			})
			.catch((err) =>
				pi.sendMessage({
					customType: "toolbox-error",
					content: `Failed to save toolbox settings: ${String(err)}`,
					display: true,
				}),
			);
	}

	/** Raw persisted state from disk, or undefined when absent/corrupt. */
	function loadFromFile(): { raw: unknown; legacy: boolean } | undefined {
		const raw = config(toolboxSection);
		return Object.keys(raw).length ? { raw, legacy: !isStringArray(raw.disabledTools) } : undefined;
	}

	/** Latest toolbox-config entry in the session, or undefined. */
	function loadFromSession(ctx: ExtensionContext): unknown {
		if (!ctx?.sessionManager) return undefined;
		// getEntries() returns ALL entries in the session file — unlike getBranch()
		// which only walks ancestors. Custom entries appended via appendCustomEntry
		// are children of the leaf, not ancestors.
		let saved: unknown;
		for (const entry of ctx.sessionManager.getEntries()) {
			if (entry.type === "custom" && entry.customType === "toolbox-config") saved = entry.data;
		}
		return saved;
	}

	function restoreFromBranch(ctx: ExtensionContext): void {
		// Prefer file-based persistence (survives across sessions), then session
		// entries (survive branch navigation), then nothing disabled (first run).
		const names = allNames();
		const file = loadFromFile();
		const fromFile = file ? disabledFromState(file.raw, names) : undefined;
		const fromSession = fromFile ? undefined : loadFromSession(ctx);
		const disabled = fromFile ?? disabledFromState(fromSession, names) ?? [];
		disabledTools = new Set(disabled);
		loadedTools = new Set(loadedFromState(fromFile ? file?.raw : fromSession, names));
		initialized = true;
		apply();
		// Migrate a legacy allow-list file to the disabled-list form.
		if (file?.legacy && fromFile) persist();
	}

	/**
	 * Rebuild the active set from the host's own: (host active ∪ loaded ∪ add) − disabled − drop.
	 * The host already applied defaults (`defaultActive: false`) and the branch's recorded tools
	 * (Pi >= 1.3), so toolbox only enforces its explicit choices instead of re-enabling every
	 * direct tool.
	 */
	function apply(change: { add?: string; drop?: string } = {}): void {
		if (!initialized) return;
		try {
			const active = new Set(pi.getActiveTools());
			if (change.add) active.add(change.add);
			if (change.drop) active.delete(change.drop);
			pi.setActiveTools(
				pi
					.getAllTools()
					.filter(
						(tool) =>
							!disabledTools.has(tool.name) &&
							(active.has(tool.name) || loadedTools.has(tool.name)),
					)
					.map((tool) => tool.name),
			);
		} catch (err) {
			console.warn("toolbox: setActiveTools failed:", err);
		}
	}

	function stateOf(name: string): ToolState {
		if (disabledTools.has(name)) return "disabled";
		if (pi.getActiveTools().includes(name)) return "enabled";
		return isDeferred(name) ? "deferred" : "disabled";
	}

	function setState(name: string, next: ToolState): boolean {
		if (!initialized || stateOf(name) === next) return false;
		if (ALWAYS_ON_TOOLS.has(name) && next !== "enabled") return false;
		if (next === "deferred" && !isDeferred(name)) return false;
		if (next === "disabled") disabledTools.add(name);
		else disabledTools.delete(name);
		if (next === "enabled" && isDeferred(name)) loadedTools.add(name);
		else loadedTools.delete(name);
		apply(next === "enabled" ? { add: name } : { drop: name });
		persist();
		return true;
	}

	return {
		restoreFromBranch,
		stateOf,
		setState,
		isDisabled: (name: string) => initialized && disabledTools.has(name),
		/** tool_search activates its matches. Re-apply so a disabled match drops out. */
		reapply: () => apply(),
	};
}

// ─── Registration ───────────────────────────────────────────────────────────

export default function registerToolbox(pi: ExtensionAPI): void {
	once(pi, "pix-toolbox", () => register(pi));
}

function register(pi: ExtensionAPI): void {
	const state = createState(pi);

	// Defer init until tools are registered — session_start fires after all extensions load.
	// Try to restore persisted state; fall back to full init if no config found.
	pi.on("session_start", async (_event, ctx) => {
		await pixRuntime().init();
		state.restoreFromBranch(ctx);
	});

	// Re-restore when navigating branch history
	pi.on("session_tree", async (_event, ctx) => {
		state.restoreFromBranch(ctx);
	});

	// Disabled means unreachable: block direct and codemode calls, and undo a tool_search load.
	pi.on("tool_call", async (event) => {
		if (!state.isDisabled(event.toolName)) return;
		return {
			block: true,
			reason: `${event.toolName} is disabled. Ask the user to enable it in Pix tool settings.`,
		};
	});
	pi.on("tool_execution_end", async (event) => {
		if (event.toolName === "tool_search") state.reapply();
	});

	function getRows(): ToolRow[] {
		try {
			return buildRows(pi.getAllTools() ?? [], state.stateOf);
		} catch {
			return [];
		}
	}

	const ops: ToggleOps = { stateOf: state.stateOf, setState: state.setState };

	async function showPicker(ctx: Pick<ExtensionContext, "ui">): Promise<void> {
		await ctx.ui.custom<null>(
			(tui: TUI, theme: Theme, keybindings: KeybindingsManager, done: (r: null) => void) => {
				const accent = "accent";
				const mute = (s: string) => theme.fg("muted", s);
				const guide = (key: string, action: string) =>
					theme.fg("text", key) + theme.fg("muted", ` ${action}`);
				const guideSep = theme.fg("muted", " · ");

				// Marker + color per state. The text tag keeps state readable without color.
				const LOOK: Record<ToolState, { mark: string; color: "success" | "accent" | "warning" }> = {
					enabled: { mark: icon("status.ok"), color: "success" },
					deferred: { mark: "~", color: "accent" },
					disabled: { mark: "#", color: "warning" },
				};

				const labelFor = (r: ToolRow): string => {
					const s = ALWAYS_ON_TOOLS.has(r.name) ? "enabled" : ops.stateOf(r.name);
					const look = LOOK[s];
					const name = s === "enabled" ? theme.fg("success", r.name) : theme.fg("muted", r.name);
					const kindIcon = icon(
						ALWAYS_ON_TOOLS.has(r.name) ? "lock" : canDefer(r) ? "status.pending" : "audio.play",
					);
					return `${theme.fg(canDefer(r) ? "accent" : "dim", padIcon(kindIcon, 3))} ${theme.fg(look.color, look.mark)} ${name}`;
				};

				const descFor = (r: ToolRow): string => {
					const s = ALWAYS_ON_TOOLS.has(r.name) ? "enabled" : ops.stateOf(r.name);
					const kind = toolKind(r);
					const tag = theme.fg(LOOK[s].color, (kind === "always-on" ? "fixed on" : s).padEnd(8));
					return `${theme.fg(kind === "deferrable" ? "accent" : "dim", kind.padEnd(10))} ${tag} ${mute("·")} ${theme.fg("dim", r.description || "(no description)")}`;
				};

				const rows = getRows();
				const alwaysOnCount = (pi.getAllTools() ?? []).filter((tool) =>
					ALWAYS_ON_TOOLS.has(tool.name),
				).length;
				const byValue = new Map<string, ToolRow>();
				const toItem = (r: ToolRow): SelectItem => {
					byValue.set(r.name, r);
					return {
						value: r.name,
						label: labelFor(r),
						description: descFor(r),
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
				const internal = list as unknown as {
					items: SelectItem[];
					filteredItems: SelectItem[];
					selectedIndex: number;
				};

				const TABS = ["Tools", "MCP"] as const;
				let tab: (typeof TABS)[number] = "Tools";
				const inTab = (it: SelectItem) => (byValue.get(it.value)?.mcp === true) === (tab === "MCP");
				const tabLabel = (name: (typeof TABS)[number]) => {
					const n = rows.filter((r) => r.mcp === (name === "MCP")).length;
					return name === "Tools"
						? `Tools (${n - alwaysOnCount} adjustable + ${alwaysOnCount} always-on)`
						: `MCP (${n})`;
				};
				// Sub-tabs (`` ` ``), like every /pix panel: `tab` belongs to the /pix tab bar.
				const tabBar = (width: number) => [
					renderSubTabBar(TABS.map(tabLabel), tabLabel(tab), theme, width),
					renderTabRule(theme, width),
				];

				const search = new ListFilter();
				let statusText = "";
				const pager = new ModalPager();

				const refreshLabels = () => {
					for (const it of internal.items) {
						const r = byValue.get(it.value);
						if (!r) continue;
						it.label = labelFor(r);
						it.description = descFor(r);
					}
					list.invalidate();
					tui.requestRender?.();
				};

				const setSelected = (next: ToolState | "cycle") => {
					const sel = list.getSelectedItem();
					const row = sel && byValue.get(sel.value);
					if (!row) return;
					const target = next === "cycle" ? nextState(row, ops.stateOf(row.name)) : next;
					statusText = theme.fg("dim", toggleTool(target, row.name, rows, ops));
					refreshLabels();
				};

				const applyFilter = (q: string) => {
					const query = q.trim();
					const items = internal.items.filter(inTab);
					internal.filteredItems =
						query.length === 0
							? items
							: fuzzyFilter(
									items,
									query,
									(it: SelectItem) => `${it.value} ${it.description ?? ""}`,
								);
					internal.selectedIndex = 0;
					list.invalidate();
				};
				applyFilter("");

				const switchTab = () => {
					tab = TABS[(TABS.indexOf(tab) + 1) % TABS.length] ?? "Tools";
					statusText = "";
					applyFilter(search.query);
					pager.followSelection();
				};

				list.onSelect = () => done(null);
				list.onCancel = () => done(null);

				return {
					render(w: number) {
						const mw = modalWidth(w);
						const inner = mw - 4; // CHROME = 2 border + 2 padding
						const footer = statusText ? ["", statusText] : [""];
						const shown = internal.filteredItems.length;
						// maxVisible = all items, so list line i is filteredItems[i].
						const body = shown ? list.render(inner) : [search.noMatch(theme)];
						const selLine = internal.selectedIndex;
						const selected = list.getSelectedItem();
						const row = selected && byValue.get(selected.value);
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
							(search.typing
								? search.guides().map(([key, action]) => guide(key, action))
								: [
										guide("↑↓", "move"),
										...(fixed || !row
											? []
											: [
													guide("space/enter", "change"),
													guide("ctrl+e", "enable"),
													...(canDefer(row) ? [guide("ctrl+f", "defer")] : []),
													guide("ctrl+d", "disable"),
												]),
										guide("`", "sub-tab"),
										...search.guides().map(([key, action]) => guide(key, action)),
										guide("←→/PgUp/PgDn", "inspect"),
										guide("esc", "close"),
									]
							).join(guideSep),
						);
						const result = frameModal({
							width: mw,
							maxHeight: terminalModalHeight(tui.terminal.rows),
							minHeight: MIN_MODAL_HEIGHT,
							header: [
								theme.fg(accent, theme.bold(`${icon("tools")}  Toolbox`)),
								...tabBar(inner),
								search.line(theme, inner, shown, internal.items.filter(inTab).length),
								"",
							],
							body,
							selectedBodyRange: pager.selectedRange({ start: selLine, end: selLine + 1 }),
							footer,
							bodyOffset: pager.bodyOffset,
							color: (s) => theme.fg(accent, s),
							bg: (s) => theme.bg("customMessageBg", s),
							fg: (s) => theme.fg("text", s),
						});
						pager.sync(result);
						return result.lines;
					},
					invalidate() {
						list.invalidate();
					},
					handleInput(data: string) {
						if (pager.handleInput(data, keybindings, true)) {
							tui.requestRender?.();
							return;
						}
						const nav =
							keybindings.matches(data, "tui.select.up") ||
							keybindings.matches(data, "tui.select.down");
						if (search.typing && !nav) {
							search.handleInput(data);
							applyFilter(search.query);
							pager.followSelection();
						} else if (nav) {
							list.handleInput?.(data);
							pager.followSelection();
						} else if (keybindings.matches(data, "tui.select.cancel")) {
							if (!search.clear()) {
								done(null);
								return;
							}
							applyFilter("");
						} else if (matchesKey(data, "/")) {
							search.open();
						} else if (isSubTabKey(data)) {
							switchTab();
						} else if (
							matchesKey(data, Key.space) ||
							keybindings.matches(data, "tui.select.confirm")
						) {
							setSelected("cycle");
						} else if (matchesKey(data, Key.ctrl("e"))) {
							setSelected("enabled");
						} else if (matchesKey(data, Key.ctrl("f"))) {
							setSelected("deferred");
						} else if (matchesKey(data, Key.ctrl("d"))) {
							setSelected("disabled");
						}
						list.invalidate();
						tui.requestRender?.();
					},
				};
			},
			{ overlay: true, overlayOptions: modalOverlayOptions() },
		);
	}

	// `/pix tools` opens this tab directly; no separate /toolbox command to keep in sync.
	registerPackageSettings(pi, {
		id: "pix-toolbox",
		label: "Tools",
		open: async (ctx) => {
			await showPicker(ctx);
		},
	});
}
