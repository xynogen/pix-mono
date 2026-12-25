/** Card and execution shell shared by the `fetch` and `search` actions. */

import { renderCall } from "@xynogen/pix-pretty/render-row";
import { makeFailureResult, runToolExecution } from "@xynogen/pix-runtime/tool-execution";
import { makeRenderResult } from "./render.ts";

interface Details {
	outcome: "running" | "success" | "cancelled" | "error";
	target: string;
	meta: string;
}

/** The self-framed renderers of one action; `arg` names the parameter shown in the call row. */
export function actionRenderers(
	action: "fetch" | "search",
	arg: "url" | "query",
	target: (value: string) => string = (value) => value,
) {
	return {
		renderShell: "self" as const,
		renderCall: renderCall<unknown>(
			"web",
			(args) => String((args as Partial<Record<typeof arg, string>>)[arg] ?? ""),
			() => action,
		),
		renderResult: makeRenderResult<Details>({
			tool: "web",
			title: `web · ${action}`,
			target: (details) => target(details.target),
			meta: (details) => details.meta,
			status: (details) =>
				details.outcome === "error"
					? "error"
					: details.outcome === "cancelled"
						? "warning"
						: "success",
		}),
	};
}

/** Report progress, run, and map the result or failure to the card details. */
export function runAction(
	options: {
		signal: AbortSignal | undefined;
		onUpdate:
			| ((value: { content: { type: "text"; text: string }[]; details: Details }) => void)
			| undefined;
	},
	labels: { running: string; cancelled: string },
	target: string,
	run: () => Promise<{ text: string; meta: string }>,
) {
	return runToolExecution({
		...options,
		onError: (error, cancelled) => makeFailureResult(error, cancelled, target, labels.cancelled),
		execute: async ({ update }) => {
			update({
				content: [{ type: "text", text: `${labels.running}: ${target}...` }],
				details: { outcome: "running", target, meta: "running" },
			});
			const { text, meta } = await run();
			return {
				content: [{ type: "text" as const, text }],
				details: { outcome: "success", target, meta },
			};
		},
	});
}
