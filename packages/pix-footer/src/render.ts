/** Footer rendering: segment builders and the composed status row. */

import { basename } from "node:path";
import { stripVTControlCharacters } from "node:util";
import { benchScoreColor, lookupBenchmark } from "@xynogen/pix-data";
import { icon } from "@xynogen/pix-pretty/icon-catalog";
import { fadePaint, fadeText } from "@xynogen/pix-pretty/text";
import {
	type mixColors,
	sliceByColumn,
	visibleWidth,
	wrapTextWithAnsi,
} from "@xynogen/pix-pretty/tui";
import { fmtTokenCount } from "@xynogen/pix-pretty/widget-format";
import { config } from "@xynogen/pix-runtime/config";
import type {
	ExtensionAPI,
	ExtensionContext,
	ReadonlyFooterDataProvider,
} from "@xynogen/pix-runtime/host";
import { prettySection } from "@xynogen/pix-runtime/sections";
import type { SystemStats } from "@xynogen/pix-runtime/sysstat";
import type { computeSessionTotals, GitStatus, SessionTotals } from "./lib.ts";

type ThinkingLevel = "off" | "minimal" | "low" | "medium" | "high" | "xhigh" | "max";

export type Theme = {
	fg(color: string, text: string): string;
	getThinkingBorderColor(level: ThinkingLevel): (text: string) => string;
	colors?: {
		dim: Parameters<typeof mixColors>[0];
		customMessageBg: Parameters<typeof mixColors>[1];
	};
	style?: (text: string, style: { fg: ReturnType<typeof mixColors> }) => string;
};

const THINKING_LEVELS = new Set<string>([
	"off",
	"minimal",
	"low",
	"medium",
	"high",
	"xhigh",
	"max",
]);

export function renderThinkingLevel(theme: Theme, level: string, text: string): string {
	if (!THINKING_LEVELS.has(level)) return theme.fg("dim", text);
	return theme.getThinkingBorderColor(level as ThinkingLevel)(text);
}

// basename splits on \ too on Windows. A root ("/", "C:\\") has no basename, so show it whole.
const shortCwd = (cwd: string): string => basename(cwd) || cwd;

/** Session tokens and spend in USD; `~` marks catalog estimates rather than provider billing. */
export function renderTokens(
	totals: SessionTotals,
	theme: Theme,
	faded: boolean,
	parts: typeof prettySection.defaults.footer,
): string {
	let s = parts.tokens
		? `${icon("net.in")} ${fmtTokenCount(totals.input)} ${icon("net.out")} ${fmtTokenCount(totals.output)}`
		: "";
	if (parts.cost && totals.cost > 0)
		s += `${s ? " · " : ""}$${totals.billed ? "" : "~"}${totals.cost.toFixed(3)}`;
	return s ? theme.fg(faded ? "muted" : "dim", s) : "";
}

/** Bracketed model context: "[used/total · pct%]". */
function renderCtxUsage(
	usage: { percent?: number | null; contextWindow?: number } | undefined,
	theme: Theme,
): string {
	if (usage?.percent == null || !usage?.contextWindow) return "";
	const pct = Math.round(usage.percent);
	const used = Math.round((usage.percent / 100) * usage.contextWindow);
	const pctColor = pct >= 80 ? "error" : pct >= 50 ? "warning" : "success";
	return (
		theme.fg("muted", "[") +
		theme.fg("success", fmtTokenCount(used)) +
		theme.fg("muted", `/${fmtTokenCount(usage.contextWindow)} · `) +
		theme.fg(pctColor, `${pct}%`) +
		theme.fg("muted", "]")
	);
}

type SysIcon = "sys.cpu" | "sys.gpu" | "sys.ram";

/** CPU usage + temperature ⋮ GPU usage + temperature ⋮ RAM usage. */
export function renderSystem(stats: SystemStats, theme: Theme): string {
	const value = (n: number | undefined, unit: string, warn: number, err: number) =>
		n === undefined
			? theme.fg("muted", "—")
			: theme.fg(n >= err ? "error" : n >= warn ? "warning" : "dim", `${n}${unit}`);
	const group = (key: SysIcon, usage: number | undefined, temp?: number) =>
		theme.fg("muted", `${icon(key)} `) +
		value(usage, "%", key === "sys.ram" ? 80 : 70, 90) +
		(key === "sys.ram" ? "" : ` ${value(temp, "°C", 75, 90)}`);
	return [
		group("sys.cpu", stats.cpu, stats.cpuTemp),
		group("sys.gpu", stats.gpu, stats.gpuTemp),
		group("sys.ram", stats.ram),
	].join(theme.fg("muted", " ⋮ "));
}

/** Local wall clock, "HH:MM". */
function renderClock(now: Date, theme: Theme): string {
	const hhmm = now.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false });
	return theme.fg("muted", `${icon("clock")} `) + theme.fg("dim", hhmm);
}

/** Branch + dirty/ahead/behind markers. */
function renderBranch(
	branch: string | null,
	gs: GitStatus | null,
	theme: Theme,
): { branchSeg: string; markersSeg: string } {
	if (!branch) return { branchSeg: "", markersSeg: "" };
	const dirty = gs?.dirty ?? false;
	const branchSeg = ` ${theme.fg("dim", branch) + (dirty ? theme.fg("error", "*") : "")}`;
	const markers: string[] = [];
	if (gs) {
		if (gs.staged > 0) markers.push(theme.fg("success", `+${gs.staged}`));
		if (gs.unstaged > 0) markers.push(theme.fg("error", `${icon("git.unstaged")}${gs.unstaged}`));
		if (gs.untracked > 0) markers.push(theme.fg("warning", `?${gs.untracked}`));
		if (gs.ahead > 0) markers.push(theme.fg("accent", `${icon("git.ahead")}${gs.ahead}`));
		if (gs.behind > 0) markers.push(theme.fg("accent", `${icon("git.behind")}${gs.behind}`));
	}
	return { branchSeg, markersSeg: markers.join(" ") };
}

/** "<modelId> [· thinking] [· ctxK · $in/$out]" */
function renderModel(
	model:
		| {
				id?: string;
				provider?: string;
				name?: string;
				contextWindow?: number;
				maxTokens?: number;
				cost?: { input?: number; output?: number; cacheRead?: number; cacheWrite?: number };
		  }
		| undefined,
	thinking: string,
	theme: Theme,
	parts: typeof prettySection.defaults.footer,
	context = "",
): string {
	const rawId = model?.id ?? "?";
	const id = rawId.replace(/^[a-z]+\//i, "");
	let out = parts.model ? theme.fg("muted", `${icon("model")}  `) + theme.fg("accent", id) : "";
	const separator = () => (out ? theme.fg("muted", " · ") : "");
	const THINK_ABBR: Record<string, string> = {
		minimal: "min",
		low: "low",
		medium: "med",
		high: "high",
		xhigh: "xhigh",
		off: "off",
	};
	if (parts.thinking && thinking) {
		const abbr = THINK_ABBR[thinking] ?? thinking.slice(0, 3);
		out += separator() + renderThinkingLevel(theme, thinking, abbr);
	}
	if (context) out += (out ? " " : "") + context;
	const bench = lookupBenchmark(id);
	if (parts.score && bench) {
		const score = bench.overallScore ?? "?";
		const scoreColor = benchScoreColor(bench.overallScore);
		out += separator() + theme.fg(scoreColor, `${icon("score")}${score}`);
	}
	return out;
}

/** Replace verbose status text with icon + value. */
export function compactStatus(key: string, value: string, theme: Theme): string {
	// Inspect the raw text, keep the colored string for output.
	const raw = stripVTControlCharacters(value);
	switch (key) {
		case "pi-lens-lsp": {
			const legacyCount = raw.match(/LSP Active \((\d+)\)/)?.[1];
			const activeList = raw.match(/LSP Active:\s*([^·]+)/)?.[1];
			const failedList = raw.match(/LSP Failed:\s*([^·]+)/)?.[1];
			const count = (list: string | undefined) =>
				list ? list.split(",").filter((id) => id.trim().length > 0).length : 0;
			const activeCount = legacyCount ? Number(legacyCount) : count(activeList);
			const failedCount = count(failedList);
			if (activeCount > 0)
				return theme.fg(
					"success",
					`${icon("lsp")}  ${activeCount}${failedCount > 0 ? ` !${failedCount}` : ""}`,
				);
			if (failedCount > 0) return theme.fg("error", `${icon("lsp")}  !${failedCount}`);
			if (/LSP Inactive/.test(raw)) return theme.fg("muted", `${icon("lsp")}  off`);
			return value;
		}
		case "mcp": {
			const m = raw.match(/(\d+)\/(\d+)\s+servers/);
			if (m) return theme.fg("dim", `${icon("mcp")} ${m[1]}/${m[2]}`);
			return value;
		}
		case "caveman": {
			const m = raw.match(/caveman level:\s*(\S+)/);
			if (m) return theme.fg("dim", `${icon("opt.caveman")} ${m[1]}`);
			return value;
		}
		default:
			return value;
	}
}

/** Pull mode out of extension statuses; return (modePart, otherParts joined). */
function renderStatuses(
	statuses: ReadonlyMap<string, string>,
	sep: string,
	theme: Theme,
): { modePart: string; unattendedPart: string; otherPart: string } {
	const mode = statuses.get("plan") ?? statuses.get("phase");
	const ORDER = ["mcp", "pi-lens-lsp", "caveman"];
	const seen = new Set<string>(["plan", "phase", "unattended"]);
	const others: string[] = [];
	for (const k of ORDER) {
		const v = statuses.get(k);
		seen.add(k);
		if (!v) continue;
		others.push(compactStatus(k, v, theme));
	}
	for (const [k, v] of statuses) {
		if (seen.has(k) || !v) continue;
		others.push(compactStatus(k, v, theme));
	}
	return {
		modePart: mode ?? "",
		unattendedPart: statuses.get("unattended") ?? "",
		otherPart: others.join(sep),
	};
}

/** Mutable footer state: written by the event hooks, read on every paint. */
export interface FooterState {
	liveTps: string | null;
	/** TPS and tokens share visibility: "on" → (4s) → "dim" → (4s) → "off". */
	tokensState: "on" | "dim" | "off";
	totals: SessionTotals;
	resolvePrice?: Parameters<typeof computeSessionTotals>[1];
	gitStatus: GitStatus | null;
	sysStats: SystemStats;
	requestRender: (() => void) | null;
}

export interface FooterView {
	state: FooterState;
	pi: ExtensionAPI;
	ctx: ExtensionContext;
	theme: Theme;
	footerData: ReadonlyFooterDataProvider;
}

/** The status row(s) at `width` columns, without the outer padding. */
export function renderFooterRow(
	width: number,
	{ state, pi, ctx, theme, footerData }: FooterView,
): string[] {
	const sep = theme.fg("muted", " │ ");

	// A version-skewed pix-runtime copy can own the globalThis singleton and
	// parse "pretty" without the footer key. Merge defaults so render never sees undefined.
	const parts = { ...prettySection.defaults.footer, ...config(prettySection).footer };
	const tokens =
		state.tokensState === "off"
			? ""
			: renderTokens(state.totals, theme, state.tokensState === "dim", { ...parts, cost: false });
	const spend = renderTokens(state.totals, theme, false, { ...parts, tokens: false });
	const model = renderModel(
		ctx.model,
		pi.getThinkingLevel?.() ?? "",
		theme,
		parts,
		parts.context ? renderCtxUsage(ctx.getContextUsage?.(), theme) : "",
	);
	const { branchSeg, markersSeg } = renderBranch(footerData.getGitBranch(), state.gitStatus, theme);
	const { modePart, unattendedPart, otherPart } = renderStatuses(
		footerData.getExtensionStatuses(),
		sep,
		theme,
	);

	const loc = parts.cwd
		? theme.fg("muted", `${icon("cwd")}  `) + theme.fg("accent", shortCwd(ctx.cwd))
		: "";
	const left = [
		parts.mode ? modePart : "",
		loc + (parts.git ? branchSeg : ""),
		parts.git ? markersSeg : "",
		model,
	]
		.filter(Boolean)
		.join(sep);
	const right = [
		[
			parts.tps && state.tokensState !== "off"
				? theme.fg(state.tokensState === "dim" ? "muted" : "dim", state.liveTps ?? "— t/s")
				: "",
			tokens,
			spend,
		]
			.filter(Boolean)
			.join(theme.fg("muted", " · ")),
		parts.statuses ? unattendedPart : "",
		parts.statuses ? otherPart : "",
		parts.system ? renderSystem(state.sysStats, theme) : "",
		parts.clock ? renderClock(new Date(Date.now()), theme) : "",
	]
		.filter(Boolean)
		.join(sep);
	const line = [left, right].filter(Boolean).join(sep);
	if (!line || width < 1) return [];
	const gap = width - visibleWidth(left) - visibleWidth(right);
	if (left && right && gap >= 3) return [left + " ".repeat(gap) + right];
	if (parts.wrap) return wrapTextWithAnsi(line, width);
	if (visibleWidth(line) <= width) return [line];
	const head = sliceByColumn(line, 0, Math.max(0, width - 8), true);
	const start = visibleWidth(head);
	return [
		head +
			fadeText(
				sliceByColumn(line, start, visibleWidth(line) - start, true),
				width - start,
				fadePaint(theme),
			),
	];
}
