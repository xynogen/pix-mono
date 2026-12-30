import type { ToolRenderers } from "@xynogen/pix-pretty/tui";
import {
	type AgentToolResult,
	codemodeExtension,
	type ExtensionAPI,
} from "@xynogen/pix-runtime/host";
import { once } from "@xynogen/pix-runtime/once";
import { renderCall, renderResult, scriptIntent } from "./codemode.ts";
import { renderToolSearchCall, renderToolSearchResult } from "./tool-search.ts";

const INTENT_RULE =
	"codemode: start the script with a `// <short plain-English intent>` comment (after `// @options:` if used). It is shown to the user.";

export default function pixCodemodeExtension(pi: ExtensionAPI): void {
	once(pi, "pix-codemode", () => {
		const nested = new Map<string, Map<string, AgentToolResult<unknown>>>();

		// Every tool that runs code states why. Say it up front, and reject a script without it.
		pi.on("before_agent_start", (event) => {
			const sections = event.systemPromptOptions?.sections;
			if (sections && pi.getActiveTools().includes("codemode"))
				sections.codemode_intent = INTENT_RULE;
		});
		pi.on("tool_call", (event) => {
			if (event.toolName !== "codemode" || scriptIntent(event.input.code)) return;
			return { block: true, reason: INTENT_RULE };
		});

		pi.on("tool_execution_start", (event) => {
			if (event.toolName === "codemode") nested.set(event.toolCallId, new Map());
		});
		pi.on("tool_execution_end", (event) => {
			if (event.parentToolCallId) {
				nested.get(event.parentToolCallId)?.set(event.toolCallId, {
					...event.result,
					isError: event.isError,
				});
			}
			if (event.toolName === "codemode") nested.delete(event.toolCallId);
		});
		pi.on("tool_execution_update", (event) => {
			if (event.toolName !== "codemode") return;
			const results = nested.get(event.toolCallId);
			const details = event.partialResult?.details as { calls?: { id: string }[] } | undefined;
			if (!results?.size || !details?.calls) return;
			details.calls = details.calls.map((call) => ({ ...call, result: results.get(call.id) }));
		});
		pi.on("tool_result", (event) => {
			if (event.toolName !== "codemode") return;
			const results = nested.get(event.toolCallId);
			if (!results?.size) return;
			const details = event.details as { calls?: { id: string }[] } | undefined;
			return {
				details: {
					...details,
					calls: details?.calls?.map((call) => ({ ...call, result: results.get(call.id) })),
				},
			};
		});
		pi.on("session_shutdown", () => {
			nested.clear();
		});
		// Pix renderers take structural theme/ctx types, so cast them to the host shape once.
		const renderers = (r: object) => r as ToolRenderers;
		const rendererApi = pi as Omit<ExtensionAPI, "registerToolRenderer"> &
			Partial<Pick<ExtensionAPI, "registerToolRenderer">>;
		if (typeof rendererApi.registerToolRenderer === "function") {
			rendererApi.registerToolRenderer((name, next) =>
				name === "codemode"
					? renderers({ renderCall, renderResult, renderShell: "self" })
					: name === "tool_search"
						? renderers({
								renderCall: renderToolSearchCall,
								renderResult: renderToolSearchResult,
								renderShell: "self",
							})
						: next(),
			);
			return;
		}
		const createCodemode = codemodeExtension();
		if (!createCodemode) {
			pi.on("session_start", (_event, ctx) => {
				ctx.ui.notify("pix-codemode requires a Pi host with createCodemodeExtension.", "warning");
			});
			return;
		}
		const proxy = new Proxy(pi, {
			get(target, key) {
				if (key === "registerTool") {
					return (tool: Parameters<ExtensionAPI["registerTool"]>[0]) =>
						pi.registerTool({
							...tool,
							...(tool.name !== "codemode"
								? {}
								: {
										// SAFETY: the proxy sees registerTool with unknown args; these renderers belong to the codemode tool, whose args are { code }.
										renderCall: renderCall as unknown as NonNullable<typeof tool.renderCall>,
										renderResult: renderResult as unknown as NonNullable<typeof tool.renderResult>,
										renderShell: "self" as const,
									}),
						});
				}
				const value = Reflect.get(target, key, target);
				return typeof value === "function" ? value.bind(target) : value;
			},
		});
		// ponytail: older hosts lack the renderer hook. Keep their existing tool wrapper.
		pi.on("session_start", () => {
			const tools = pi.getAllTools();
			if (tools.some((tool) => tool.name === "codemode")) createCodemode()(proxy);
		});
	});
}
