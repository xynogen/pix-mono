/**
 * pix-gate — prompt.ts
 *
 * Thin adapter: maps gate severity/rule → showOverlay (pix-pretty).
 * All dialog logic lives in @xynogen/pix-pretty/gate-overlay.
 */

import {
	COMMAND_HINT,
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
	/** What matched, for the targeted dialog when this is the only concern. */
	rule?: Rule;
	pathMatch?: { rule: PathRule; path: string; op: string };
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
		"icon" | "title" | "body" | "command" | "accent" | "timeoutMs" | "state" | "signal"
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

export function commandConcern(rule: Rule): Concern {
	return {
		icon: SEVERITY_ICON[rule.severity],
		label: rule.severity.toUpperCase(),
		detail: rule.reason,
		tier: SEVERITY_TIER[rule.severity],
		rule,
	};
}

export function pathConcern(rule: PathRule, path: string, op: string): Concern {
	return {
		icon: PATH_SEVERITY_ICON[rule.severity],
		label: rule.severity.toUpperCase(),
		detail: `${rule.reason} — ${path}`,
		tier: SEVERITY_TIER[rule.severity],
		pathMatch: { rule, path, op },
	};
}

/**
 * Dialog for `sorted` (highest tier first). A lone matched rule gets its targeted
 * dialog; anything else is merged under one title.
 */
function dialogFor(sorted: Concern[], highest: Concern) {
	const only = sorted.length === 1 ? highest : undefined;
	const rule = only?.rule;
	const pathMatch = only?.pathMatch;
	if (pathMatch) {
		const { severity, reason } = pathMatch.rule;
		// block: deny-first. warn: allow-first. info: never prompted (notify only).
		return {
			subject: "file" as const,
			denyFirst: severity === "block",
			icon: PATH_SEVERITY_ICON[severity],
			title: `${titleCase(severity)} — ${reason}`,
			body: [`${pathMatch.op.toUpperCase()} ${pathMatch.path}`],
			accent: PATH_SEVERITY_COLOR[severity],
			timeoutMs: PATH_TIMEOUT_MS[severity],
		};
	}
	const behaves: Rule["severity"] =
		rule?.severity ??
		(highest.tier >= SEVERITY_TIER.block
			? "critical"
			: highest.tier >= SEVERITY_TIER.dangerous
				? "dangerous"
				: "risky");
	return {
		subject: "command" as const,
		denyFirst: behaves === "critical",
		icon: rule && SEVERITY_ICON[behaves],
		// Merged title: unique severity types, joined with " + "
		title: rule
			? `${titleCase(behaves)} — ${rule.reason}`
			: [...new Set(sorted.map((c) => `${c.icon} ${c.label}`))].join(" + "),
		body: rule
			? [COMMAND_HINT]
			: [COMMAND_HINT, ...sorted.map((c) => `${c.icon} ${c.label} — ${c.detail}`)],
		accent: SEVERITY_COLOR[behaves],
		timeoutMs: TIMEOUT_MS[behaves],
	};
}

/** Ask once about every concern raised by one tool call. */
export async function promptConcerns(
	ui: GatePromptUI,
	concerns: Concern[],
	events?: UserPromptState["events"],
	signal?: AbortSignal,
	command?: string,
	/** Name of the subagent that asks, when it is not this session. */
	agent?: string,
	intent?: string,
): Promise<GateDecision> {
	// Sort by tier desc so the highest-severity concern drives dialog behavior.
	const sorted = [...concerns].sort((a, b) => b.tier - a.tier);
	const highest = sorted[0];
	if (!highest) throw new Error("promptConcerns requires at least one concern");
	const dialog = dialogFor(sorted, highest);
	const state = events && {
		events,
		source: "gate",
		message: `${highest.label} ${dialog.subject === "file" ? "path" : "command"} approval required`,
	};
	const title = agent ? `${dialog.title} (subagent ${agent})` : dialog.title;
	// Labelled as the AI's claim: the command below it is what runs.
	const body = intent ? [`AI intent: ${intent}`, ...dialog.body] : dialog.body;
	return confirmGate(ui, { ...dialog, title, body, command, state, signal });
}
