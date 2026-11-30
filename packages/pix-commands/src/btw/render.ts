import { cardMarkdown, commandCard } from "@xynogen/pix-pretty/command-card";
import { clickToggle } from "@xynogen/pix-pretty/render-row";
import { Spacer, Text } from "@xynogen/pix-pretty/tui";
import { formatDuration } from "@xynogen/pix-pretty/widget-format";
import type { ExtensionAPI } from "@xynogen/pix-runtime/host";

export interface BtwMessageDetails {
	question: string;
	answer: string;
	/** Captured reasoning/thinking from the child session (empty when none). */
	thinking: string;
	model: string;
	thinkingLevel: string;
	durationMs: number;
	toolUses: number;
	error?: string;
}

export function registerBtwRenderer(pi: Pick<ExtensionAPI, "registerEntryRenderer">): void {
	// A display-only CustomEntry (not a CustomMessageEntry): it never enters the
	// main agent's LLM context and never steers the running turn, so the card can
	// be appended the instant the side question finishes — even mid-stream.
	pi.registerEntryRenderer<BtwMessageDetails>("pix-btw-answer", (entry, options, theme) => {
		const details = entry.data;
		if (!details) return undefined;
		const failed = Boolean(details.error);
		const header = {
			status: failed ? "error" : "success",
			title: "BTW",
			meta: [
				details.model,
				details.thinkingLevel,
				formatDuration(details.durationMs, "btw"),
				details.toolUses > 0 && `${details.toolUses} tools`,
			],
			prompt: details.question,
		} as const;

		const build = (expanded: boolean) => {
			const card = commandCard(theme, header);

			if (failed) {
				card.addChild(new Text(theme.fg("error", details.error ?? "Unknown error"), 1, 0));
				return card;
			}

			// Reasoning is preserved but collapsed by default: shown only when the host
			// requests the expanded view, never discarded (see AGENTS.md §1.3).
			if (details.thinking) {
				if (expanded) {
					card.addChild(new Text(theme.fg("dim", theme.bold("Reasoning")), 1, 0));
					card.addChild(new Text(theme.fg("thinkingText", details.thinking), 1, 0));
					card.addChild(new Spacer(1));
				} else {
					card.addChild(
						new Text(theme.fg("muted", "› reasoning hidden — click or expand to view"), 1, 0),
					);
					card.addChild(new Spacer(1));
				}
			}

			card.addChild(cardMarkdown(details.answer, theme));
			return card;
		};
		// Only the reasoning section depends on `expanded`; a card without it stays static.
		return details.thinking && !failed
			? clickToggle(options.expanded, build)
			: build(options.expanded);
	});
}
