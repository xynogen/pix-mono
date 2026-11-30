/**
 * ui/command-result.ts — result card for a `/agent` run.
 *
 * A display-only CustomEntry, like the /btw card: it never enters the main agent's
 * LLM context and never steers the running turn, so it lands the moment the agent
 * finishes. The full result is kept; collapse only shortens the view.
 */

import { cardMarkdown, commandCard } from "@xynogen/pix-pretty/command-card";
import { clickToggle } from "@xynogen/pix-pretty/render-row";
import { pluralize } from "@xynogen/pix-pretty/text";
import { Text } from "@xynogen/pix-pretty/tui";
import { formatDuration } from "@xynogen/pix-pretty/widget-format";
import type { ExtensionAPI } from "@xynogen/pix-runtime/host";
import type { AgentRecord, TerminalAgentStatus } from "../types.ts";

export const COMMAND_RESULT_TYPE = "pix-agent-result";
/** Result lines shown before the card collapses the rest behind a click. */
const PREVIEW_LINES = 20;

export interface CommandResultDetails {
	id: string;
	type: string;
	prompt: string;
	status: TerminalAgentStatus;
	model?: string;
	durationMs: number;
	toolUses: number;
	result: string;
	error?: string;
}

export function commandResultDetails(record: AgentRecord): CommandResultDetails {
	return {
		id: record.id,
		type: record.type,
		prompt: record.description,
		status: record.status as TerminalAgentStatus,
		model: record.invocation?.modelName,
		durationMs: (record.completedAt ?? Date.now()) - record.startedAt,
		toolUses: record.toolUses,
		result: record.result?.trim() ?? "",
		error: record.error,
	};
}

export function registerCommandResultRenderer(
	pi: Pick<ExtensionAPI, "registerEntryRenderer">,
): void {
	pi.registerEntryRenderer<CommandResultDetails>(COMMAND_RESULT_TYPE, (entry, options, theme) => {
		const d = entry.data;
		if (!d) return undefined;
		const ok = d.status === "completed" || d.status === "steered";
		const header = {
			status: ok ? "success" : d.status === "error" ? "error" : "warning",
			title: "AGENT",
			meta: [
				d.id,
				d.type !== "general" && d.type,
				d.model,
				formatDuration(d.durationMs, "btw"),
				d.toolUses > 0 && `${d.toolUses} tools`,
				!ok && d.status,
			],
			prompt: d.prompt,
		} as const;
		const lines = d.result.split("\n");
		const cut = lines.length > PREVIEW_LINES;

		const build = (expanded: boolean) => {
			const card = commandCard(theme, header);
			if (d.error) card.addChild(new Text(theme.fg("error", d.error), 1, 0));
			const body = expanded || !cut ? d.result : lines.slice(0, PREVIEW_LINES).join("\n");
			if (body) card.addChild(cardMarkdown(body, theme));
			else if (!d.error) card.addChild(new Text(theme.fg("muted", "No output."), 1, 0));
			if (cut && !expanded)
				card.addChild(
					new Text(
						theme.fg(
							"muted",
							`… ${pluralize(lines.length - PREVIEW_LINES, "more line")} — click or expand to view`,
						),
						1,
						0,
					),
				);
			return card;
		};
		return cut ? clickToggle(options.expanded, build) : build(options.expanded);
	});
}
