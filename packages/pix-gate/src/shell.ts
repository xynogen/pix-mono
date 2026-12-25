/**
 * Bash structure for gate rules. Rules see commands Bash would run, not quoted text,
 * comments or heredoc data. Any parse problem returns undefined so the caller keeps
 * the raw-string regex fallback.
 */
import { parseWithGrammar, type SgNode } from "@xynogen/pix-runtime/ast";

const SHELL = /^(?:.*\/)?(?:sh|bash|zsh|dash|ksh)$/;
const INTERPRETER = /^(?:.*\/)?(?:sh|bash|zsh|dash|ksh|eval|source|\.)$/;
const MAX_NESTING = 4;
// Literal text may contain shell punctuation; keep it from looking like a command boundary.
const literal = (text: string): string => text.replace(/[;&|\n()`<>]/g, " ");

function word(node: SgNode): string {
	switch (node.kind()) {
		case "raw_string":
			return literal(node.text().slice(1, -1));
		case "ansi_c_string":
			return literal(node.text().slice(2, -1));
		case "string":
			return node
				.children()
				.filter((child) => child.kind() !== '"')
				.map(word)
				.join("");
		case "string_content":
			return literal(node.text());
		case "command_name":
		case "concatenation":
			return node.children().map(word).join("");
		case "word":
			return literal(node.text().replace(/\\(.)/g, "$1"));
		default:
			return node.text();
	}
}

/** Shell source carried by a word, without punctuation masking. */
function source(node: SgNode): string {
	switch (node.kind()) {
		case "raw_string":
			return node.text().slice(1, -1);
		case "ansi_c_string":
			return node.text().slice(2, -1);
		case "string":
			return node
				.children()
				.filter((child) => child.kind() !== '"')
				.map(source)
				.join("");
		case "command_name":
		case "concatenation":
			return node.children().map(source).join("");
		case "word":
			return node.text().replace(/\\(.)/g, "$1");
		default:
			return node.text();
	}
}

function commandParts(command: SgNode): SgNode[] {
	return command
		.children()
		.filter((child) => child.kind() !== "variable_assignment" && child.kind() !== "comment");
}

function commandWords(command: SgNode): string[] {
	return commandParts(command).map(word);
}

/** Payloads for `bash -c`, `sudo sh -lc`, `eval`, and similar inline shell commands. */
function shellPayloads(parts: SgNode[]): string[] {
	const words = parts.map(source);
	const payloads: string[] = [];
	for (let i = 0; i < words.length; i++) {
		const name = words[i] ?? "";
		if (/^(?:.*\/)?eval$/.test(name)) {
			payloads.push(words.slice(i + 1).join(" "));
			continue;
		}
		if (!SHELL.test(name)) continue;
		for (let j = i + 1; j < words.length; j++) {
			const flag = words[j] ?? "";
			if (!flag.startsWith("-") || flag.startsWith("--")) break;
			if (!flag.slice(1).includes("c")) continue;
			const payload = words[j + 1];
			if (payload !== undefined) payloads.push(payload);
			break;
		}
	}
	return payloads;
}

export interface BashUnits {
	/** Command, pipeline and redirect text for the gate rules. */
	units: string[];
	/** Words of each simple command; a quoted argument stays one word. */
	commands: string[][];
}

async function commandUnits(command: string, depth: number): Promise<BashUnits | undefined> {
	const parsed = await parseWithGrammar("bash", command);
	if (parsed.kind !== "ok" || parsed.root.findAll({ rule: { kind: "ERROR" } }).length > 0) {
		return undefined;
	}
	const root = parsed.root;
	const units: string[] = [];
	const commands: string[][] = [];
	const nested: string[] = [];
	let interpreter = false;
	for (const node of root.findAll({ rule: { kind: "command" } })) {
		const parts = commandParts(node);
		const words = parts.map(word);
		interpreter ||= words.some((part) => INTERPRETER.test(part));
		units.push(words.join(" "));
		commands.push(words);
		nested.push(...shellPayloads(parts));
	}
	for (const node of root.findAll({ rule: { kind: "pipeline" } })) {
		units.push(
			node
				.findAll({ rule: { kind: "command" } })
				.map((command) => commandWords(command).join(" "))
				.join(" | "),
		);
	}
	for (const node of root.findAll({ rule: { kind: "file_redirect" } })) {
		units.push(node.children().map(word).join(" "));
	}
	if (root.findAll({ rule: { kind: "function_definition" } }).length > 0) units.push(root.text());
	// A heredoc can feed a shell through a pipeline, so any shell in the command checks every body.
	if (interpreter) {
		nested.push(...root.findAll({ rule: { kind: "heredoc_body" } }).map((body) => body.text()));
	}
	for (const source of nested) {
		if (depth >= MAX_NESTING) return undefined;
		const inner = await commandUnits(source, depth + 1);
		if (!inner) return undefined;
		units.push(...inner.units);
		commands.push(...inner.commands);
	}
	return { units, commands };
}

/** Normalized command units for gate rules, or undefined when parsing is not reliable. */
export function bashCommandUnits(command: string): Promise<BashUnits | undefined> {
	return commandUnits(command, 0);
}
