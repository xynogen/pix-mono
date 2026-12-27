/** Tool rows and gate states shared by the gate (toolbox.ts) and the picker (picker.ts). */

import type { ToolInfo } from "@xynogen/pix-runtime/host";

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
export const toolKind = (row: ToolRow): "always-on" | "direct" | "deferrable" =>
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
