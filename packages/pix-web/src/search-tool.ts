import { StringEnum } from "@xynogen/pix-data/ai";
import { defineTool } from "@xynogen/pix-runtime/host";
import { Type } from "typebox";
import { actionRenderers, runAction } from "./action.ts";
import { configuredProvider, modelField } from "./config.ts";
import { searchConfig } from "./search-config.ts";
import type { SearchType } from "./search-providers.ts";
import { runSearch } from "./search-runner.ts";

/** The `search` action of the `web` tool. */
export function searchTool() {
	return defineTool({
		name: "search",
		label: "Search",
		...actionRenderers("search", "query", (query) => `“${query}”`),
		description: "Search the web through a configured provider.",
		parameters: Type.Object({
			query: Type.String({ description: "Search query" }),
			search_type: Type.Optional(
				StringEnum(["web", "news"] as const, {
					description: "Search type (default web).",
				}),
			),
			max_results: Type.Optional(
				Type.Number({ description: "Max results (default 5, max 10)", default: 5 }),
			),
			model: modelField,
		}),
		async execute(_id, raw, signal, onUpdate) {
			const params = raw as {
				query: string;
				search_type?: SearchType;
				max_results?: number;
				model?: string;
			};
			const labels = { running: "Searching", cancelled: "Search cancelled." };
			return runAction({ signal, onUpdate }, labels, params.query, async () => {
				const maxResults = Math.min(Math.max(params.max_results ?? 5, 1), 10);
				const result = await runSearch(
					{
						query: params.query,
						searchType: params.search_type ?? "web",
						maxResults,
						signal,
						model: params.model,
					},
					configuredProvider(searchConfig, params.model),
				);
				const text = result.data
					.map((item, index) => {
						const meta = item.publishedAt ? `\n   ${item.publishedAt}` : "";
						return `${index + 1}. ${item.title || item.url}\n   ${item.url}${meta}${item.snippet ? `\n   ${item.snippet}` : ""}`;
					})
					.join("\n\n");
				const fallbackMeta = result.errors.length > 0 ? ` · ${result.errors.length} failed` : "";
				return {
					text: text || "No results.",
					meta: `${result.data.length} ${result.data.length === 1 ? "result" : "results"} · ${result.provider}${params.model ? `/${params.model}` : ""}${fallbackMeta}`,
				};
			});
		},
	});
}
