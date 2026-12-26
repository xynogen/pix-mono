/**
 * pix-gate — prompt.ts
 *
 * Thin adapter: maps gate severity/rule → showOverlay (pix-pretty).
 * All dialog logic lives in @xynogen/pix-pretty/gate-overlay.
 */

import {
	type ConfirmConfig,
	type OverlayResult,
	showOverlay,
} from "@xynogen/pix-pretty/gate-overlay";
import { icon } from "@xynogen/pix-pretty/icon-catalog";
import type { UserPromptState } from "@xynogen/pix-pretty/user-prompt";
import type { ExtensionContext } from "@xynogen/pix-runtime/host";
import type { PathRule, Rule } from "./lib.ts";

export interface GateDecision {
	approved: boolean;
	/** "Approved" | "Blocked by user" | "Timed out" */
	reason: string;
}

/** Single concern — path hit or command hit — shown in the merged dialog body. */
export interface Concern {
	icon: string;
	label: string;
	detail: string;
	/** Highest severity tier (for dialog behavior). "critical" > "block" > "dangerous" > "warn" > "risky". */
	tier: number;
	/** Set on path concerns only: what matched, for the single-path dialog. */
	pathMatch?: { rule: PathRule; path: string };
}

export type GatePromptUI = ExtensionContext["ui"];

/** Title Case a severity tier for dialog titles: "critical" → "Critical". */
function titleCase(word: string): string {
	return word ? word[0]!.toUpperCase() + word.slice(1).toLowerCase() : word;
}

const TIMEOUT_MS: Record<Rule["severity"], number> = {
	critical: 15_000,
	dangerous: 30_000,
	risky: 60_000,
};

const SEVERITY_COLOR: Record<Rule["severity"], string> = {
	critical: "error",
	dangerous: "warning",
	risky: "accent",
};

// Getters: the icon mode can change while the session runs.
export const SEVERITY_ICON: Record<Rule["severity"], string> = {
	get critical() {
		return icon("status.blocked");
	},
	get dangerous() {
		return icon("status.warn");
	},
	get risky() {
		return icon("status.pending");
	},
};

const PATH_SEVERITY_COLOR: Record<PathRule["severity"], string> = {
	block: "error",
	warn: "warning",
	info: "accent",
};

export const PATH_SEVERITY_ICON: Record<PathRule["severity"], string> = {
	get block() {
		return icon("status.blocked");
	},
	get warn() {
		return icon("status.warn");
	},
	get info() {
		return icon("status.active");
	},
};

const PATH_TIMEOUT_MS: Record<PathRule["severity"], number> = {
	block: 15_000,
	warn: 30_000,
	info: 0, // info never shows a dialog
};

/** Tier for dialog behavior — higher = more restrictive (deny-first, shorter timeout). */
export const SEVERITY_TIER: Record<Rule["severity"] | PathRule["severity"], number> = {
	critical: 5,
	block: 4,
	dangerous: 3,
	warn: 2,
	risky: 1,
	info: 0,
};

/** The one confirm/deny dialog: shared choices and result mapping. */
async function confirmGate(
	ui: GatePromptUI,
	{
		subject,
		denyFirst,
		...overlay
	}: Pick<
		ConfirmConfig,
		"icon" | "title" | "body" | "accent" | "timeoutMs" | "state" | "signal"
	> & { subject: "command" | "file"; denyFirst: boolean },
): Promise<GateDecision> {
	const command = subject === "command";
	const allow = {
		value: "yes",
		label: command ? "Allow — run command" : "Allow — access file",
		description: command ? "Run the command" : "Proceed with file access",
	};
	const deny = {
		value: "no",
		label: command ? "Deny — block command" : "Deny — block file",
		description: command ? "Prevent this command from running" : "Deny this file access",
	};
	// Deny listed first makes it the default selected item.
	const choices = denyFirst
		? [deny, { ...allow, label: `${allow.label} (risky)`, description: "Allow once" }]
		: [allow, deny];

	const result: OverlayResult = await showOverlay(ui, { ...overlay, mode: "confirm", choices });

	if (result.action === "approved") return { approved: true, reason: "Approved" };
	if (result.action === "timeout") return { approved: false, reason: "Timed out" };
	return { approved: false, reason: "Blocked by user" };
}

/**
 * Show confirm/deny dialog for a path access.
 * block: deny-first. warn: allow-first. info: never called (notify only).
 */
export async function promptPathDecision(
	ui: GatePromptUI,
	hit: PathRule,
	op: string,
	path: string,
	state?: UserPromptState,
	signal?: AbortSignal,
): Promise<GateDecision> {
	return confirmGate(ui, {
		subject: "file",
		denyFirst: hit.severity === "block",
		state,
		signal,
		icon: PATH_SEVERITY_ICON[hit.severity],
		title: `${titleCase(hit.severity)} — ${hit.reason}`,
		body: [`${op.toUpperCase()} ${path}`],
		accent: PATH_SEVERITY_COLOR[hit.severity],
		timeoutMs: PATH_TIMEOUT_MS[hit.severity],
	});
}

/**
 * Show a single merged dialog for a bash command that hit BOTH path rules AND
 * command-gate rules. Combines all concerns under one title, one confirm/deny.
 */
export async function promptMergedGateDecision(
	ui: GatePromptUI,
	concerns: Concern[],
	state?: UserPromptState,
): Promise<GateDecision> {
	// Sort by tier desc so the highest-severity concern drives dialog behavior.
	const sorted = [...concerns].sort((a, b) => b.tier - a.tier);
	const highest = sorted[0];
	if (!highest) throw new Error("promptMergedGateDecision requires at least one concern");
	const behaves: Rule["severity"] =
		highest.tier >= SEVERITY_TIER.block
			? "critical"
			: highest.tier >= SEVERITY_TIER.dangerous
				? "dangerous"
				: "risky";

	return confirmGate(ui, {
		subject: "command",
		denyFirst: behaves === "critical",
		state,
		// Title: unique severity types, joined with " + "
		title: [...new Set(sorted.map((c) => `${c.icon} ${c.label}`))].join(" + "),
		body: [
			"Review the command in the tool card below.",
			...sorted.map((c) => `${c.icon} ${c.label} — ${c.detail}`),
		],
		accent: SEVERITY_COLOR[behaves],
		timeoutMs: TIMEOUT_MS[behaves],
	});
}

/**
 * Show the confirm/deny dialog for a matched command.
 * Critical is deny-first; dangerous/risky are allow-first.
 */
export async function promptGateDecision(
	ui: GatePromptUI,
	hit: Rule,
	state?: UserPromptState,
): Promise<GateDecision> {
	return confirmGate(ui, {
		subject: "command",
		denyFirst: hit.severity === "critical",
		state,
		icon: SEVERITY_ICON[hit.severity],
		title: `${titleCase(hit.severity)} — ${hit.reason}`,
		body: ["Review the command in the tool card below."],
		accent: SEVERITY_COLOR[hit.severity],
		timeoutMs: TIMEOUT_MS[hit.severity],
	});
}
