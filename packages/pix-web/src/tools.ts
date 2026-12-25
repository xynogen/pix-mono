import { StringEnum } from "@xynogen/pix-data/ai";
import { renderCall } from "@xynogen/pix-pretty/render-row";
import { defineTool } from "@xynogen/pix-runtime/host";
import { truncateOutput } from "@xynogen/pix-runtime/output";
import { makeFailureResult, runToolExecution } from "@xynogen/pix-runtime/tool-execution";
import { Type } from "typebox";
import { fetchConfig } from "./config.ts";
import type { FetchFormat } from "./providers.ts";
import { makeRenderResult } from "./render.ts";
import { runFetch } from "./runner.ts";

type Outcome = "running" | "success" | "cancelled" | "error";
interface Details {
	outcome: Outcome;
	target: string;
	meta: string;
}
function configuredProvider(): string[] | undefined {
	return fetchConfig.provider === "auto" ? undefined : [fetchConfig.provider];
}

/** The `fetch` action of the `web` tool. */
export function fetchTool() {
	return defineTool({
		name: "fetch",
		label: "Fetch",
		renderShell: "self",
		description: "Fetch a URL as plain text through a configured provider.",
		renderCall: renderCall<unknown>(
			"web",
			(args) => String((args as { url?: string }).url ?? ""),
			() => "fetch",
		),
		renderResult: makeRenderResult<Details>({
			tool: "web",
			title: "web · fetch",
			target: (details) => details.target,
			meta: (details) => details.meta,
			status: (details) =>
				details.outcome === "error"
					? "error"
					: details.outcome === "cancelled"
						? "warning"
						: "success",
		}),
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
		}),
		async execute(_id, raw, signal, onUpdate) {
			const params = raw as {
				url: string;
				format?: FetchFormat;
				max_characters?: number;
			};
			return runToolExecution({
				signal,
				onUpdate,
				onError: (error, cancelled) =>
					makeFailureResult(error, cancelled, params.url, "Fetch cancelled."),
				execute: async ({ update }) => {
					update({
						content: [{ type: "text", text: `Fetching: ${params.url}...` }],
						details: { outcome: "running", target: params.url, meta: "running" },
					});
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
						},
						configuredProvider(),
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
						content: [{ type: "text", text }],
						details: {
							outcome: "success",
							target: params.url,
							meta: `${body.length} chars · ${result.provider}${cutMeta}${fallbackMeta}`,
						},
					};
				},
			});
		},
	});
}
