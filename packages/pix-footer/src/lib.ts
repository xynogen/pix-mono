/** Pure footer logic: git status shape, session totals and TPS. */

import { resolveModelsDev } from "@xynogen/pix-data";
import type { AssistantMessage } from "@xynogen/pix-data/ai";

export interface GitStatus {
	dirty: boolean;
	staged: number;
	untracked: number;
	unstaged: number;
	ahead: number;
	behind: number;
}

export interface SessionTotals {
	input: number;
	output: number;
	cacheRead: number;
	cost: number;
	/** Every message cost is the provider-billed total, not a catalog estimate. */
	billed: boolean;
}

export function computeSessionTotals(
	entries: Iterable<unknown>,
	resolvePrice = (provider: string, id: string) => resolveModelsDev(provider, id),
): SessionTotals {
	let input = 0,
		output = 0,
		cacheRead = 0,
		cost = 0,
		billed = true;
	for (const e of entries as Iterable<{
		type: string;
		message?: Pick<AssistantMessage, "role" | "usage" | "provider" | "model">;
		usage?: AssistantMessage["usage"];
		provider?: string;
		model?: string;
	}>) {
		// `usage` entries (Pi 1.8 `appendUsage`): spend the messages do not carry, e.g. sub-agents.
		const m =
			e.type === "usage" && e.usage
				? { usage: e.usage, provider: e.provider, model: e.model }
				: e.type === "message" && e.message?.role === "assistant"
					? e.message
					: undefined;
		if (m?.usage) {
			const u = m.usage;
			input += u.input;
			output += u.output;
			cacheRead += u.cacheRead;
			let messageCost = u.cost.total;
			if (!u.cost.totalFromProvider && !(messageCost > 0) && m.provider && m.model) {
				const price = resolvePrice(m.provider, m.model)?.cost;
				if (price) {
					messageCost =
						(u.input * (price.input ?? 0) +
							u.output * (price.output ?? 0) +
							u.cacheRead * (price.cache_read ?? price.input ?? 0) +
							(u.cacheWrite ?? 0) * (price.cache_write ?? price.input ?? 0)) /
						1_000_000;
				}
			}
			cost += messageCost;
			// A zero-cost message is exact either way; only a priced estimate makes the total approximate.
			if (messageCost > 0 && !u.cost.totalFromProvider) billed = false;
		}
	}
	return { input, output, cacheRead, cost, billed };
}

/**
 * Live tokens-per-second, or null when the window is too short to trust.
 *
 * usage.output includes reasoning tokens (a subset of output). They land as one
 * lump early in the stream, so over a sub-second window they give a wild spike
 * (e.g. 800 tokens / 0.1s = 8000 t/s). The 1s floor amortizes that lump.
 */
export function computeTps(totalOutput: number, elapsedSec: number): number | null {
	if (totalOutput <= 0 || elapsedSec < 1) return null;
	return Math.round(totalOutput / elapsedSec);
}
