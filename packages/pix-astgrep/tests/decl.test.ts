import { expect, test } from "bun:test";
import type { SgNode } from "@xynogen/pix-runtime/ast";
import { findEnclosing, findSymbol } from "../src/decl.ts";

// ponytail: synthetic nodes mirror real parser output without installing grammars.
function node(kind: string, text: string, children: SgNode[] = [], name?: SgNode): SgNode {
	const pos = { line: 0, column: 0, index: 0 };
	return {
		kind: () => kind,
		text: () => text,
		range: () => ({ start: pos, end: pos }),
		children: () => (name ? [name, ...children] : children),
		field: (field: string) => (field === "name" ? (name ?? null) : null),
		isNamed: () => true,
	} as SgNode;
}

test("symbol and enclosing find Python, Bash and namespace declarations", () => {
	for (const [root, kind, nameKind] of [
		["module", "function_definition", "identifier"],
		["module", "class_definition", "identifier"],
		["program", "function_definition", "word"],
		["program", "internal_module", "identifier"],
	] as const) {
		const decl = node(kind, "body of foo", [], node(nameKind, "foo"));
		const tree = node(root, "whole file, body of foo", [decl]);
		expect(findSymbol(tree, "foo")).toBe(decl);
		expect(findEnclosing(tree, 0)).toBe(decl);
	}
	// The Python root is kind `module` and must not count as a namespace.
	expect(findEnclosing(node("module", "x = 1"), 0)).toBeUndefined();
});
