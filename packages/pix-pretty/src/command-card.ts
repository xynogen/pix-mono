/**
 * command-card.ts — the card frame for a slash command's result (/agent, /btw).
 *
 * Layout: status glyph, bold TITLE and muted `· meta`; an accent `▐` prompt row;
 * a blank row; then the body the caller adds. selectedBg keeps it apart from the
 * main thread. Each package owns its entry type and renderer; this owns the look.
 */

import type { Theme } from "@earendil-works/pi-coding-agent";
import { Box, type Component, Markdown, Spacer, Text } from "@earendil-works/pi-tui";
import { solidBackground } from "./ansi.ts";
import { icon } from "./icon-catalog.ts";
import { transformMarkdown } from "./markdown-transform.ts";
import { dotJoin } from "./render-row.ts";
import { getMarkdownTheme } from "./tui.ts";

export type CommandCardStatus = "success" | "warning" | "error";

export interface CommandCardHeader {
	status: CommandCardStatus;
	/** Shown bold, e.g. "AGENT". */
	title: string;
	/** Joined with ` · `; falsy parts are dropped. */
	meta?: ReadonlyArray<string | false | null | undefined>;
	/** What the user asked; shown dim behind an accent bar. */
	prompt?: string;
}

type CardTheme = Pick<Theme, "fg" | "bg" | "bold">;

const GLYPH = { success: "status.ok", warning: "status.warn", error: "status.error" } as const;

/** The card frame with its header rows. Callers add the body children. */
export function commandCard(theme: CardTheme, header: CommandCardHeader): Box {
	// Directive output ends styles with a full reset; keep the card color behind it.
	// Children pad themselves, not the Box: Markdown leaves image rows unpadded, and
	// framed images (math, Mermaid) indent that row to match, as in the transcript.
	const card = new Box(
		0,
		1,
		solidBackground((text) => theme.bg("selectedBg", text)),
	);
	const meta = dotJoin(header.meta ?? []);
	const glyph = theme.fg(header.status, icon(GLYPH[header.status]));
	const tail = meta ? ` ${theme.fg("muted", `· ${meta}`)}` : "";
	card.addChild(new Text(`${glyph} ${theme.bold(header.title)}${tail}`, 1, 0));
	if (header.prompt) {
		card.addChild(new Text(`${theme.fg("accent", "▐")} ${theme.fg("dim", header.prompt)}`, 1, 0));
	}
	card.addChild(new Spacer(1));
	return card;
}

/** Card body as Markdown, through the same display pipeline as main replies. */
export function cardMarkdown(text: string, theme: Pick<Theme, "fg">): Component {
	try {
		return new Markdown(
			text,
			1,
			0,
			getMarkdownTheme(),
			{ color: (value) => theme.fg("customMessageText", value) },
			{ transform: transformMarkdown },
		);
	} catch {
		return new Text(theme.fg("customMessageText", text), 1, 0);
	}
}
