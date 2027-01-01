/**
 * host-ui: how a message looks on each host. A feature says what to show; this module
 * picks the terminal form or the RPC form (Paseo renders markdown in dialogs, and shows
 * notifications as plain text).
 */

import { isRpcClient } from "@xynogen/pix-runtime/platform";
import { showControls, visibleText } from "./sanitize.ts";

type Host = { mode?: string } | undefined;

/** Severity of a dialog, as the overlay accent: red, yellow, else the theme accent. */
const ADMONITIONS: Record<string, string> = { error: "CAUTION", warning: "WARNING" };

/** Prompt text comes from the model, commands and servers: it must not format the card. */
const escapeMarkdown = (text: string) => text.replace(/[\\`*_[\]<>#|~!]/g, "\\$&");

/** A fence longer than any backtick run inside, so the content cannot close it. */
export function codeBlock(text: string, language = ""): string {
	const code = showControls(text);
	const longest = Math.max(2, ...(code.match(/`+/g) ?? []).map((run) => run.length));
	const fence = "`".repeat(longest + 1);
	return `${fence}${language}\n${code}\n${fence}`;
}

/** One paragraph per line. A URL line stays literal, so it shows exactly. */
function paragraphs(text: string, boldFirst: boolean): string {
	return visibleText(text)
		.split("\n")
		.filter(Boolean)
		.map((line, i) => {
			if (line.includes("://")) return codeBlock(line);
			return boldFirst && !i ? `**${escapeMarkdown(line)}**` : escapeMarkdown(line);
		})
		.join("\n\n");
}

/** A colored block with a bold first line. */
export function promptMarkdown(text: string, accent = "accent"): string {
	const quoted = paragraphs(text, true).replace(/^/gm, "> ");
	return `> [!${ADMONITIONS[accent] ?? "NOTE"}]\n${quoted}`;
}

type DialogUI = {
	select(title: string, options: string[], opts?: object): Promise<string | undefined>;
	input(title: string, placeholder?: string, opts?: object): Promise<string | undefined>;
	confirm(title: string, message: string, opts?: object): Promise<boolean>;
};

/**
 * The UI for plain dialogs: safe text in the terminal, markdown in an RPC client.
 * Options stay as is, because the answer is matched against them.
 */
export function dialogUI<T extends DialogUI>(ctx: { mode?: string; ui: T }, accent?: string): T {
	const { ui } = ctx;
	const rpc = isRpcClient(ctx);
	const head = (title: string) => (rpc ? promptMarkdown(title, accent) : visibleText(title));
	const body = (message: string) => (rpc ? paragraphs(message, false) : visibleText(message));
	const dialogs: DialogUI = {
		select: (title, options, opts) => ui.select(head(title), options, opts),
		input: (title, placeholder, opts) => ui.input(head(title), placeholder, opts),
		confirm: (title, message, opts) => ui.confirm(head(title), body(message), opts),
	};
	return Object.assign(Object.create(ui), dialogs);
}

/** Theme color in the terminal; an RPC client would print the escape codes. */
export function paint<C extends string>(
	ctx: { mode?: string; ui: { theme: { fg(color: C, text: string): string } } },
	color: C,
	text: string,
): string {
	return isRpcClient(ctx) ? text : ctx.ui.theme.fg(color, text);
}

/** The icon that starts a notice. RPC clients draw their own, so ours would be a second one. */
export function noticeIcon(ctx: Host, glyph: string): string {
	return isRpcClient(ctx) ? "" : `${glyph} `;
}

/** One notification line for an RPC client, which drops custom entries. */
export function notifyRpc(
	ctx:
		| (Host & { ui?: { notify(message: string, type?: "info" | "warning" | "error"): void } })
		| undefined,
	message: string,
	type: "info" | "warning" | "error" = "info",
): void {
	if (isRpcClient(ctx)) ctx?.ui?.notify(message, type);
}
