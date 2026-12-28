/**
 * card.ts — one transcript shape for every nudge.
 *
 * Collapsed (default): a single `<nudge icon> nudge <summary> · <kind>` row in the
 * shared collapsed-row layout, but with the catalog `nudge` icon in `accent`: a
 * nudge is advice, not a warning. Expanded (host expand toggle or a left click on
 * the card): the row plus the full nudge text, so collapsing hides nothing for good.
 *
 * The capability orientation is a custom MESSAGE (the model must read it); the
 * tools/loop nudges reach the model through the tool result and show the user a
 * custom ENTRY (no model context). Both render through `nudgeCard`.
 */

import { bodyBlock } from "@xynogen/pix-pretty/frame";
import { icon } from "@xynogen/pix-pretty/icon-catalog";
import { clickToggle, padIcon } from "@xynogen/pix-pretty/render-row";
import { Text } from "@xynogen/pix-pretty/tui";
import type { ExtensionAPI } from "@xynogen/pix-runtime/host";
import { isRpcClient } from "@xynogen/pix-runtime/platform";

export const NUDGE_ENTRY = "pix-nudge";
export const CAPABILITY_MESSAGE = "pix-capability-nudge";

export interface NudgeCard {
	/** Short label after the summary: "orientation", "reminder", "tool", "loop". */
	kind: string;
	/** One-line gist shown while collapsed. */
	summary: string;
	/** Full text shown when expanded — exactly what the model received. */
	body: string;
}

type CardTheme = {
	fg: (role: "accent" | "toolTitle" | "dim" | "muted", text: string) => string;
	bold: (text: string) => string;
};

/** Same layout as pix-pretty `renderRow`, with a hint icon instead of a status. */
function nudgeRow(card: Pick<NudgeCard, "kind" | "summary">, theme: CardTheme): string {
	return [
		`${theme.fg("accent", padIcon(icon("nudge")))} ${theme.fg("toolTitle", theme.bold("nudge"))}`,
		card.summary && theme.fg("dim", card.summary),
		`${theme.fg("muted", "·")} ${theme.fg("muted", card.kind)}`,
	]
		.filter(Boolean)
		.join(" ");
}

/** Collapsed: one row. Expanded: plus the dim body in the pix-pretty body column. */
export function nudgeCard(card: NudgeCard, expanded: boolean, theme: CardTheme) {
	const head = new Text(nudgeRow(card, theme), 0, 0);
	if (!expanded) return head;
	const body = bodyBlock(theme.fg("dim", card.body));
	return {
		render: (width: number): string[] => [...head.render(width), ...body.render(width)],
		invalidate: () => head.invalidate(),
	};
}

type NudgeContext = { mode?: string; ui?: { notify(message: string, type?: "info"): void } };

/** Store the card for the terminal. RPC clients drop entries, so they get one line instead. */
export function showNudge(
	pi: Pick<ExtensionAPI, "appendEntry">,
	ctx: NudgeContext | undefined,
	card: NudgeCard,
): void {
	pi.appendEntry<NudgeCard>(NUDGE_ENTRY, card);
	if (isRpcClient(ctx)) ctx?.ui?.notify(`Nudge (${card.kind}): ${card.summary}`, "info");
}

/** Register both renderers once per factory run. */
export function registerNudgeRenderers(pi: ExtensionAPI): void {
	pi.registerEntryRenderer<NudgeCard>(NUDGE_ENTRY, ({ data }, { expanded }, theme) =>
		data ? clickToggle(expanded, (open) => nudgeCard(data, open, theme)) : undefined,
	);
	// The message content is the model-facing text, so it doubles as the card body.
	pi.registerMessageRenderer<Omit<NudgeCard, "body">>(
		CAPABILITY_MESSAGE,
		(message, { expanded }, theme) => {
			const body =
				typeof message.content === "string"
					? message.content
					: message.content.map((c) => (c.type === "text" ? c.text : "")).join("\n");
			const meta = message.details ?? {
				kind: "orientation",
				summary: body.split("\n", 1)[0] ?? "",
			};
			return clickToggle(expanded, (open) => nudgeCard({ ...meta, body }, open, theme));
		},
	);
}
