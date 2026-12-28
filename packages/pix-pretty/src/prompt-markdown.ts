/** Markdown for prompts in RPC clients. Paseo renders it; a terminal would show the source. */

import { stripEscapes } from "./sanitize.ts";

/** Prompt text comes from the model, commands and servers: it must not format the card. */
const escapeMarkdown = (text: string) => text.replace(/[\\`*_[\]<>#|~!]/g, "\\$&");

/** A fence longer than any backtick run inside, so the content cannot close it. */
export function codeBlock(text: string, language = ""): string {
	const code = stripEscapes(text);
	const longest = Math.max(2, ...(code.match(/`+/g) ?? []).map((run) => run.length));
	const fence = "`".repeat(longest + 1);
	return `${fence}${language}\n${code}\n${fence}`;
}

/** First line bold, one paragraph per line. A URL line stays literal, so it shows exactly. */
export function promptMarkdown(text: string): string {
	const lines = stripEscapes(text).split("\n").filter(Boolean);
	return lines
		.map((line, i) => {
			if (line.includes("://")) return codeBlock(line);
			return i ? escapeMarkdown(line) : `**${escapeMarkdown(line)}**`;
		})
		.join("\n\n");
}

type DialogUI = {
	select(title: string, options: string[], opts?: object): Promise<string | undefined>;
	input(title: string, placeholder?: string, opts?: object): Promise<string | undefined>;
	confirm(title: string, message: string, opts?: object): Promise<boolean>;
};

/** The same UI with markdown titles. Options stay as is: the answer is matched against them. */
export function markdownUI<T extends DialogUI>(ui: T): T {
	const dialogs: DialogUI = {
		select: (title, options, opts) => ui.select(promptMarkdown(title), options, opts),
		input: (title, placeholder, opts) => ui.input(promptMarkdown(title), placeholder, opts),
		confirm: (title, message, opts) =>
			ui.confirm(
				promptMarkdown(title),
				promptMarkdown(message).replace(/^\*\*(.*)\*\*/, "$1"),
				opts,
			),
	};
	return Object.assign(Object.create(ui), dialogs);
}
