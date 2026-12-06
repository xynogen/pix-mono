/**
 * ste.ts — pure logic + Pi extension
 *
 * ASD-STE100 Simplified Technical English for reply prose. The SOP already
 * asks for an STE-inspired style; this mode makes it explicit and stricter per
 * level. Caveman sets reply length, ponytail sets what gets built, ste sets the
 * words and sentences. Pure helpers exported for tests; ste(pi, status) is the
 * extension entry, wired by index.ts.
 */

import type { ExtensionAPI } from "@xynogen/pix-runtime/host";
import { createMode, resolveLevel as resolveLevelGeneric } from "./mode.ts";
import type { OptimizerHandle, OptimizerStatus } from "./status.ts";

// ── Levels ────────────────────────────────────────────────────────────────────

export const LEVELS = ["off", "lite", "full", "ultra"] as const;

export type Level = (typeof LEVELS)[number];

export const STOP_ALIASES = new Set(["off", "stop", "quit", "0"]);

export const LEVEL_NUMBERS: Record<string, Level> = {
	"1": "lite",
	"2": "full",
	"3": "ultra",
};

export const STATUS_LABELS: Record<Exclude<Level, "off">, string> = {
	lite: "LITE",
	full: "FULL",
	ultra: "ULTRA",
};

// ── Prompt fragments ──────────────────────────────────────────────────────────

const BASE = `\
# STE100 writing
Write reply prose in ASD-STE100 Simplified Technical English. These rules govern prose only. \
Keep code, identifiers, commands, paths, and error strings exact. Reply in the user's language \
with its natural grammar. Keep standard English technical terms as-is.
- Use one name for one thing. Do not rotate synonyms for the same action.
- Use the short common word: start (not initiate), use (not utilize), make sure (not ensure), \
give (not provide), get (not obtain), show (not demonstrate).
- Use the active voice and simple tenses.
- Keep the article (a, an, the). Do not drop words to compress.`;

const INTENSITY: Record<Exclude<Level, "off">, string> = {
	lite: "Apply these rules where they make the text clearer. Natural flow wins a tie.",

	full: `\
- Use a verb for an action: "analyze the log", not "perform an analysis of the log".
- No phrasal verbs (spin up, dive into, kick off) and no marketing adjectives (seamless, robust, powerful).
- One instruction per sentence. Max 20 words for an instruction, max 25 words for other text.
- No semicolons. Write two sentences.`,

	ultra: `\
- Use a verb for an action: "analyze the log", not "perform an analysis of the log".
- No phrasal verbs (spin up, dive into, kick off) and no marketing adjectives (seamless, robust, powerful).
- One instruction per sentence. Max 20 words for an instruction, max 25 words for other text. Enforce both caps.
- No semicolons. Write two sentences.
- Strict word set: but (not however), because (not since), can (not may), must (not should).
- One fact per sentence. Use a numbered list for steps and put one action in each step.`,
};

const BOUNDARY =
	'Boundaries: ste governs wording, not reply length or content. "stop ste" or "normal mode" reverts.';

/**
 * Build the system prompt injection for a given level.
 * Returns empty string when level is "off".
 */
export function buildPrompt(level: Level): string {
	if (level === "off") return "";
	return [BASE, INTENSITY[level], BOUNDARY].join("\n");
}

// ── Level resolution ──────────────────────────────────────────────────────────

/** Resolve a raw value to a Level, or null if unrecognised. */
export function resolveLevel(arg: string): Level | null {
	return resolveLevelGeneric(arg, LEVELS, LEVEL_NUMBERS, STOP_ALIASES);
}

// ── Pi extension ────────────────────────────────────────────────────────────

export function ste(pi: ExtensionAPI, status: OptimizerStatus): OptimizerHandle {
	return createMode(pi, status, {
		name: "ste",
		help: "ste — ASD-STE100 Simplified Technical English",
		levels: LEVELS,
		buildPrompt,
		resolve: resolveLevel,
		notify: (level) => (level === "off" ? "STE mode off." : `STE: ${STATUS_LABELS[level]}`),
	});
}
