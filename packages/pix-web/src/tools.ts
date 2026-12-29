import { StringEnum } from "@xynogen/pix-data/ai";
import { defineTool } from "@xynogen/pix-runtime/host";
import { truncateOutput } from "@xynogen/pix-runtime/output";
import { Type } from "typebox";
import { actionRenderers, runAction } from "./action.ts";
import { configuredProvider, fetchConfig, modelField } from "./config.ts";
import type { FetchFormat } from "./providers.ts";
import { runFetch } from "./runner.ts";

/** The `fetch` action of the `web` tool. */
export function fetchTool() {
	return defineTool({
		name: "fetch",
		label: "Fetch",
		...actionRenderers("fetch", "url"),
		description: "Fetch a URL as plain text through a configured provider.",
		parameters: Type.Object({
			url: Type.String({ description: "URL to fetch" }),
			format: Type.Optional(
				StringEnum(["markdown", "text", "html"] as const, {
					description: "Upstream provider format. The tool always returns plain text.",
				}),
			),
			max_characters: Type.Optional(
				Type.Number({
					description: "Max characters (default 1000, 0 = up to 2000 lines / 50KB)",
					default: 1000,
				}),
			),
			model: modelField,
		}),
		async execute(_id, raw, signal, onUpdate) {
			const params = raw as {
				url: string;
				format?: FetchFormat;
				max_characters?: number;
				model?: string;
			};
			const labels = { running: "Fetching", cancelled: "Fetch cancelled." };
			return runAction({ signal, onUpdate }, labels, params.url, async () => {
				const url = new URL(params.url);
				if (url.protocol !== "http:" && url.protocol !== "https:") {
					throw new Error("Fetch URL must use HTTP or HTTPS");
				}
				const maxCharacters = Math.max(params.max_characters ?? 1000, 0);
				const result = await runFetch(
					{
						url: params.url,
						format: params.format ?? "markdown",
						maxCharacters,
						signal,
						model: params.model,
					},
					configuredProvider(fetchConfig, params.model),
				);
				const page = result.data;
				const header = [page.title ? `# ${page.title}` : "", `URL: ${page.url}`, ""]
					.filter((line, index) => line || index === 2)
					.join("\n");
				const body = `${header}\n${page.content}`;
				// Pi's limits apply to the page alone: they keep whole lines, so a header
				// in front would drop a one-line page entirely.
				const output = truncateOutput(page.content);
				const bounded = `${header}\n${output.text}`;
				const overBudget = maxCharacters > 0 && bounded.length > maxCharacters;
				const truncated = overBudget || output.truncated;
				const shown = overBudget ? bounded.slice(0, maxCharacters) : bounded;
				const text = truncated ? `${shown}\n\n[truncated]` : shown;
				const cutMeta = truncated ? " · truncated" : "";
				const fallbackMeta = result.errors.length > 0 ? ` · ${result.errors.length} failed` : "";
				return {
					text,
					meta: `${body.length} chars · ${result.provider}${params.model ? `/${params.model}` : ""}${cutMeta}${fallbackMeta}`,
				};
			});
		},
	});
}
