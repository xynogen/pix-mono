/**
 * toolbox.ts — Tools tab in /pix for user-driven tool gating
 *
 * Registers the /pix → Tools picker (`/pix tools` opens it directly) listing every
 * registered tool (built-in and MCP). Each tool has one of three states:
 *   enabled  — declared in the system prompt (pi.setActiveTools)
 *   deferred — not declared; tool_search loads it on demand (deferred exposure only)
 *   disabled — not declared and blocked, even through tool_search or codemode
 */

import { registerPackageSettings } from "@xynogen/pix-runtime";
import { ALWAYS_ON_TOOLS } from "@xynogen/pix-runtime/always-on";
import { config, pixRuntime, updateConfig } from "@xynogen/pix-runtime/config";
import { createHash } from "@xynogen/pix-runtime/crypto";
import type { ExtensionAPI, ExtensionContext, ToolInfo } from "@xynogen/pix-runtime/host";
import { once } from "@xynogen/pix-runtime/once";
import { toolboxSection } from "@xynogen/pix-runtime/sections";
import { showToolPicker } from "./picker.ts";
import type { ToggleOps, ToolState } from "./rows.ts";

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
function migrateToolName(name: string, known?: ReadonlySet<string>): string {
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

	const ops: ToggleOps = { stateOf: state.stateOf, setState: state.setState };

	// `/pix tools` opens this tab directly; no separate /toolbox command to keep in sync.
	registerPackageSettings(pi, {
		id: "pix-toolbox",
		label: "Tools",
		open: async (ctx) => {
			await showToolPicker(ctx, pi, ops);
		},
	});
}
