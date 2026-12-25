/**
 * ui/notification.ts — subagent-notification custom message renderer.
 *
 * Terminal notifications stay on one physical line by default. Expansion adds
 * the bounded result preview and diagnostic retained in the message details.
 */

import { icon } from "@xynogen/pix-pretty/icon-catalog";
import {
	COLLAPSED_TOOL_GLYPH,
	clickToggle,
	dotJoin,
	padIcon,
} from "@xynogen/pix-pretty/render-row";
import { Text } from "@xynogen/pix-pretty/tui";
import {
	formatContext,
	formatMs,
	formatSpeed,
	formatToolUses,
	formatTurns,
} from "@xynogen/pix-pretty/widget-format";
import type { ExtensionAPI } from "@xynogen/pix-runtime/host";
import type { NotificationDetails } from "../types.ts";

type NotificationTheme = {
	fg(color: string, text: string): string;
	bold(text: string): string;
};

/** Format the permanent single-row summary for a terminal background agent. */
export function formatNotificationLine(d: NotificationDetails, theme: NotificationTheme): string {
	let marker: string;
	let statusText: string;
	switch (d.status) {
		case "completed":
			marker = theme.fg("success", padIcon(COLLAPSED_TOOL_GLYPH.success));
			statusText = "completed";
			break;
		case "steered":
			marker = theme.fg("success", padIcon(COLLAPSED_TOOL_GLYPH.success));
			statusText = "completed (steered)";
			break;
		case "stopped":
			marker = theme.fg("muted", padIcon(icon("status.blocked")));
			statusText = "stopped";
			break;
		case "aborted":
			marker = theme.fg("warning", padIcon(COLLAPSED_TOOL_GLYPH.warning));
			statusText = "aborted";
			break;
		case "error":
			marker = theme.fg("error", padIcon(COLLAPSED_TOOL_GLYPH.error));
			statusText = "error";
	}

	const parts: string[] = [];
	if (d.modelName) parts.push(theme.fg("muted", `[${d.modelName}]`));
	if (d.turnCount > 0) parts.push(theme.fg("muted", formatTurns(d.turnCount, d.maxTurns)));
	if (d.toolUses > 0) parts.push(theme.fg("muted", formatToolUses(d.toolUses)));
	const context = formatContext(d.contextUsage);
	if (context) parts.push(theme.fg("muted", context));
	const speed = formatSpeed(d.outputTokens ?? 0, d.streamingMs ?? d.durationMs);
	if (speed) parts.push(theme.fg("muted", speed));
	if (d.durationMs > 0) parts.push(theme.fg("muted", formatMs(d.durationMs)));

	const dot = (s: string) => theme.fg("muted", s);
	let statusColor: "error" | "muted" | "success" | "warning" = "success";
	if (d.status === "error") statusColor = "error";
	else if (d.status === "aborted") statusColor = "warning";
	else if (d.status === "stopped") statusColor = "muted";
	let line = dotJoin(
		[
			`${marker} ${theme.fg("dim", d.description)}`,
			parts.length > 0 && dotJoin(parts, dot),
			theme.fg(statusColor, statusText),
		],
		dot,
	);
	if (d.status === "error" && d.error) line += theme.fg("error", `: ${d.error.slice(0, 100)}`);
	return line;
}

/** Register the subagent-notification message renderer. */
export function registerNotificationRenderer(pi: ExtensionAPI): void {
	pi.registerMessageRenderer<NotificationDetails>(
		"subagent-notification",
		(message, { expanded }, theme) => {
			const details = message.details;
			if (!details) return undefined;

			return clickToggle(expanded, (open) => {
				let output = formatNotificationLine(details, theme);
				if (open) {
					for (const line of details.resultPreview.split("\n").slice(0, 30)) {
						output += `\n${theme.fg("dim", `  ${line}`)}`;
					}
					if (details.resultTruncated) {
						output += `\n${theme.fg("muted", "  … preview truncated; use agent_control action=result for full output")}`;
					}
					if (details.error) output += `\n${theme.fg("error", `  ${details.error}`)}`;
				}
				return new Text(output, 0, 0);
			});
		},
	);
}
