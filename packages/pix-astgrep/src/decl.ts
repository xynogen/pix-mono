/**
 * decl.ts — what counts as a declaration, shared by `outline`, `symbol` and
 * `enclosing`, plus the load/parse/result path of the two single-node actions.
 */

import { relative, resolve } from "node:path";
import { type ExecuteCtx, grammarConsent } from "@xynogen/pix-pretty/grammar-consent";
import { abortable, cancellationCheckpoint } from "@xynogen/pix-runtime/abort";
import { languageForFile, parseWithGrammar, type SgNode } from "@xynogen/pix-runtime/ast";
import { readFileSync } from "@xynogen/pix-runtime/fs";
import { truncateStringToBytes } from "@xynogen/pix-runtime/utf8";
import { grammarErrorResult } from "./grammar-result.ts";

const MAX_BYTES = 16 * 1024;

// One union across grammars: a kind a grammar does not have never matches.
export const DECL_KINDS: ReadonlySet<string> = new Set([
	// TypeScript / JavaScript (`internal_module` and `module` are namespaces)
	"function_declaration",
	"generator_function_declaration",
	"class_declaration",
	"abstract_class_declaration",
	"interface_declaration",
	"type_alias_declaration",
	"enum_declaration",
	"method_definition",
	"public_field_definition",
	"lexical_declaration",
	"internal_module",
	"module",
	// Python, Bash (`function_definition` also C/C++)
	"function_definition",
	"class_definition",
	// Go, Java
	"method_declaration",
	"constructor_declaration",
	"record_declaration",
	"type_declaration",
	"type_spec",
	// Rust
	"function_item",
	"struct_item",
	"enum_item",
	"trait_item",
	"type_item",
	"mod_item",
]);

/** Declared name: the grammar's name field, else the first identifier in a bounded descent. */
export function nameOf(node: SgNode, depth = 3): string {
	if (depth < 0) return "";
	// C/C++ keep the name under nested `declarator` fields.
	const named = node.field("name") ?? node.field("declarator");
	if (named) return named.kind().endsWith("declarator") ? nameOf(named, depth) : named.text();
	for (const child of node.children()) {
		if (child.kind().endsWith("identifier")) return child.text();
	}
	for (const child of node.children()) {
		const found = nameOf(child, depth - 1);
		if (found) return found;
	}
	return "";
}

/** Smallest node below the root that `match` accepts; `enter` prunes subtrees. */
function smallest(
	root: SgNode,
	match: (node: SgNode) => boolean,
	enter: (node: SgNode) => boolean = () => true,
): SgNode | undefined {
	// The root is skipped: Python's root kind is `module`.
	const stack: SgNode[] = [...root.children()];
	let best: SgNode | undefined;
	while (stack.length > 0) {
		const node = stack.pop();
		if (!node || !enter(node)) continue;
		// isNamed: the `module` keyword token shares its kind with the node.
		if (node.isNamed() && match(node)) {
			if (!best || node.text().length < best.text().length) best = node;
		}
		for (const child of node.children()) stack.push(child);
	}
	return best;
}

/** Smallest declaration named `name`. */
export function findSymbol(root: SgNode, name: string): SgNode | undefined {
	return smallest(
		root,
		(node) =>
			(DECL_KINDS.has(node.kind()) || node.kind() === "variable_declarator") &&
			nameOf(node) === name,
	);
}

/** Smallest declaration whose range covers the zero-based line. */
export function findEnclosing(root: SgNode, line: number): SgNode | undefined {
	return smallest(
		root,
		(node) => DECL_KINDS.has(node.kind()),
		(node) => {
			const r = node.range();
			return r.start.line <= line && line <= r.end.line;
		},
	);
}

/** Read and parse one file, pick a node, and return its source as a tool result. */
export async function readNode(options: {
	type: "pixReadSymbol" | "pixReadEnclosing";
	cwd: string;
	path: string;
	signal: AbortSignal | undefined;
	ctx: unknown;
	find(root: SgNode): SgNode | undefined;
	label(node: SgNode): string;
	missing(rel: string): string;
}) {
	const { type, cwd, signal } = options;
	await cancellationCheckpoint(signal);
	const abs = resolve(cwd, options.path);
	const rel = relative(cwd, abs);
	const fail = (text: string, outcome: "unsupported" | "error" | "empty") => ({
		content: [{ type: "text" as const, text }],
		details: { _type: type, outcome },
		isError: true,
	});

	const lang = languageForFile(abs);
	if (!lang) return fail(`Unsupported language for ${rel}.`, "unsupported");

	let source: string;
	try {
		source = readFileSync(abs, "utf8");
	} catch {
		return fail(`Cannot read ${rel}.`, "error");
	}

	const parsed = await abortable(
		parseWithGrammar(lang, source, grammarConsent(options.ctx as ExecuteCtx, signal), signal),
		signal,
	);
	signal?.throwIfAborted();
	if (parsed.kind !== "ok") return grammarErrorResult(parsed, lang, type);
	const node = options.find(parsed.root);
	if (!node) return fail(options.missing(rel), "empty");

	let body = node.text();
	let truncated = false;
	if (Buffer.byteLength(body, "utf8") > MAX_BYTES) {
		body = truncateStringToBytes(body, MAX_BYTES);
		truncated = true;
	}
	const line = node.range().start.line + 1;
	const header = `${rel}:${line}  ${options.label(node)}${truncated ? " (truncated)" : ""}`;
	return {
		content: [{ type: "text" as const, text: `${header}\n${body}` }],
		details: { _type: type, outcome: "success" as const, line, truncated },
	};
}
