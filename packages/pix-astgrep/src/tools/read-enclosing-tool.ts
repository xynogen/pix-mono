/**
 * read-enclosing-tool.ts — the `ast` tool's `enclosing` action.
 *
 * The reverse of the `symbol` action: given a line, return the smallest named
 * declaration that encloses it. Use it when you know a location but not the
 * symbol name. Supports the six ast-grep grammars.
 */

import { defineTool } from "@xynogen/pix-runtime/host";
import { Type } from "typebox";
import { findEnclosing, nameOf, readNode } from "../decl.ts";
import { astCall, astResult } from "../render.ts";

export interface ReadEnclosingToolDeps {
	cwd: string;
}

export function readEnclosingTool(deps: ReadEnclosingToolDeps) {
	const { cwd } = deps;

	return defineTool({
		name: "enclosing",
		label: "Read enclosing",
		description: "Read the smallest declaration covering a one-based line. Grammar-dependent.",
		parameters: Type.Object({
			path: Type.String({ description: "Source file, e.g. `src/app.ts`." }),
			line: Type.Integer({ minimum: 1, description: "One-based line inside the symbol." }),
		}),

		renderCall: astCall<{ path?: string; line?: number }>("enclosing", (a, t) =>
			a.path ? t.fg("dim", `${a.path}:${a.line ?? ""}`) : "",
		),
		renderResult: astResult("enclosing"),

		async execute(_id, params, signal, _onUpdate, ctx) {
			const line = params.line as number;
			return readNode({
				type: "pixReadEnclosing",
				cwd,
				path: params.path as string,
				signal,
				ctx,
				find: (root) => findEnclosing(root, line - 1),
				label: (node) => nameOf(node) || node.kind(),
				missing: (rel) => `No enclosing declaration at ${rel}:${line}.`,
			});
		},
	});
}
