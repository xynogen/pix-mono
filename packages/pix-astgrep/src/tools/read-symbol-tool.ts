/**
 * read-symbol-tool.ts — the `ast` tool's `symbol` action.
 *
 * Return the exact source of one named top-level symbol in a file. It parses
 * the file with ast-grep and finds a declaration node whose name matches. This
 * gives the agent a symbol body without reading the whole file.
 *
 * Covers the six ast-grep grammars. For a language it cannot parse, it returns
 * a clear "unsupported" result.
 */

import { defineTool } from "@xynogen/pix-runtime/host";
import { Type } from "typebox";
import { findSymbol, readNode } from "../decl.ts";
import { astCall, astResult } from "../render.ts";

export interface ReadSymbolToolDeps {
	cwd: string;
}

export function readSymbolTool(deps: ReadSymbolToolDeps) {
	const { cwd } = deps;

	return defineTool({
		name: "symbol",
		label: "Read symbol",
		description: "Read one named declaration. Grammar-dependent; not semantic resolution.",
		parameters: Type.Object({
			path: Type.String({ description: "Source file, e.g. `src/app.ts`." }),
			symbol: Type.String({ description: "Exact symbol name to read." }),
		}),

		renderCall: astCall<{ path?: string; symbol?: string }>(
			"symbol",
			(a, t) => t.fg("dim", a.symbol ?? "") + (a.path ? t.fg("muted", ` · ${a.path}`) : ""),
		),
		renderResult: astResult("symbol"),

		async execute(_id, params, signal, _onUpdate, ctx) {
			const symbol = params.symbol as string;
			return readNode({
				type: "pixReadSymbol",
				cwd,
				path: params.path as string,
				signal,
				ctx,
				find: (root) => findSymbol(root, symbol),
				label: () => symbol,
				missing: (rel) => `Symbol "${symbol}" not found in ${rel}.`,
			});
		},
	});
}
