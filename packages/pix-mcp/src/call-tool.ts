/**
 * call-tool.ts — the one MCP tool/resource call used by the direct tools and the `mcp`
 * proxy: resource read, UI session, elicitation, output guard. Callers map only `details`.
 */

import { abortable } from "@xynogen/pix-runtime/abort";
import { getErrorMessage } from "@xynogen/pix-runtime/errors";
import { isRpcClient } from "@xynogen/pix-runtime/platform";
import type { Connection } from "./connect.ts";
import {
	guardedMcpDetails,
	guardMcpOutput,
	resolveMcpOutputGuardOptions,
} from "./mcp-output-guard.ts";
import { isUrlElicitationRequired } from "./sdk.ts";
import type { McpExtensionState } from "./state.ts";
import { formatSchema } from "./tool-metadata.ts";
import { resolveMcpResultContent, transformMcpContent } from "./tool-registrar.ts";
import type { ContentBlock, McpContent, ToolMetadata } from "./types.ts";
import { maybeStartUiSession, type UiSessionRuntime } from "./ui-session.ts";

type McpCallTarget = Pick<
	ToolMetadata,
	"originalName" | "inputSchema" | "resourceUri" | "uiResourceUri" | "uiStreamMode"
>;

interface McpCallOutcome {
	content: ContentBlock[];
	/** `mcpResult` / `outputGuard`, when the guard produced them. */
	guardDetails: Record<string, unknown>;
	failure?:
		| { error: "tool_error" }
		| { error: "call_failed" | "aborted"; message: string }
		| { error: "url_elicitation_required"; action: string };
	uiOpen?: boolean;
}

interface McpCallOptions {
	/** Expose the raw MCP result as `details.mcpResult`. */
	rawResult?: boolean;
	/** Report the UI as open for a UI tool even when no session started. */
	assumeUiOpen?: boolean;
}

export async function callMcpTool(
	state: McpExtensionState,
	serverName: string,
	connection: Connection,
	tool: McpCallTarget,
	args: Record<string, unknown> | undefined,
	signal: AbortSignal | undefined,
	options: McpCallOptions = {},
): Promise<McpCallOutcome> {
	let uiSession: UiSessionRuntime | null = null;
	const requestOptions =
		state.manager.getRequestOptions?.(serverName, signal) ?? (signal ? { signal } : undefined);
	const outputGuardOptions = resolveMcpOutputGuardOptions(state.config.settings);
	const schemaText = () =>
		tool.inputSchema ? `\n\nExpected parameters:\n${formatSchema(tool.inputSchema)}` : "";

	try {
		state.manager.touch(serverName);
		state.manager.incrementInFlight(serverName);

		if (tool.resourceUri) {
			const result = await connection.client.readResource(
				{ uri: tool.resourceUri },
				requestOptions,
			);
			const content = (result.contents ?? []).map((c) => ({
				type: "text" as const,
				text:
					"text" in c
						? c.text
						: "blob" in c
							? `[Binary data: ${(c as { mimeType?: string }).mimeType ?? "unknown"}]`
							: JSON.stringify(c),
			}));
			const guarded = await guardMcpOutput(
				content.length > 0 ? content : [{ type: "text" as const, text: "(empty resource)" }],
				outputGuardOptions,
			);
			return { content: guarded.content, guardDetails: guardedMcpDetails(guarded) };
		}

		// An RPC client is remote: a viewer would open on the Pi machine.
		const noViewer = !!tool.uiResourceUri && isRpcClient(state);
		uiSession =
			tool.uiResourceUri && !noViewer
				? await maybeStartUiSession(state, {
						serverName,
						toolName: tool.originalName,
						toolArgs: args ?? {},
						uiResourceUri: tool.uiResourceUri,
						streamMode: tool.uiStreamMode,
					})
				: null;

		const result = await abortable(
			connection.client.callTool(
				{ name: tool.originalName, arguments: args ?? {}, _meta: uiSession?.requestMeta },
				requestOptions,
			),
			signal,
		);
		// SAFETY: SDK callTool result is the same protocol payload expected by UI session bridge.
		uiSession?.sendToolResult(
			result as unknown as import("@modelcontextprotocol/client").CallToolResult,
		);
		// SAFETY: MCP call results are object payloads; SDK's inferred union omits a string index signature.
		const raw = result as unknown as Record<string, unknown>;
		const rawMcpResult = options.rawResult ? raw : undefined;

		const content = result.isError
			? transformMcpContent((result.content ?? []) as McpContent[])
			: resolveMcpResultContent(raw);
		const outputContent =
			content.length > 0 ? content : [{ type: "text" as const, text: "(empty result)" }];

		if (result.isError) {
			const guarded = await guardMcpOutput(outputContent, {
				...outputGuardOptions,
				prefix: "Error: ",
				suffix: schemaText(),
				emptyTextFallback: "Tool execution failed",
				rawMcpResult,
			});
			return {
				content: guarded.content,
				guardDetails: guardedMcpDetails(guarded),
				failure: { error: "tool_error" },
			};
		}

		const uiOpen = !noViewer && (options.assumeUiOpen ? !!tool.uiResourceUri : !!uiSession);
		const uiMessage = noViewer
			? "No interactive UI is available in this client."
			: uiSession?.reused
				? "Updated the open UI."
				: "Interactive UI is now open in your browser. I'll respond to your prompts and intents as you interact with it.";
		const guarded = await guardMcpOutput(outputContent, {
			...outputGuardOptions,
			...(uiOpen || noViewer ? { suffix: `\n\n${uiMessage}` } : {}),
			rawMcpResult,
		});
		return { content: guarded.content, guardDetails: guardedMcpDetails(guarded), uiOpen };
	} catch (error) {
		if (isUrlElicitationRequired(error)) {
			const action = await state.manager.handleUrlElicitationRequired(serverName, error);
			const message =
				action === "accept"
					? "The original MCP tool did not run. Complete the opened browser interaction, then retry the tool."
					: `The URL interaction was ${action === "decline" ? "declined" : "cancelled"}.`;
			uiSession?.sendToolCancelled(message);
			return {
				content: [{ type: "text" as const, text: message }],
				guardDetails: {},
				failure: { error: "url_elicitation_required", action },
			};
		}
		const message = getErrorMessage(error);
		uiSession?.sendToolCancelled(message);
		const guarded = await guardMcpOutput([{ type: "text" as const, text: message }], {
			...outputGuardOptions,
			prefix: "Failed to call tool: ",
			suffix: schemaText(),
		});
		return {
			content: guarded.content,
			guardDetails: guardedMcpDetails(guarded),
			failure: {
				// Only the caller's own signal is a cancel; a server failure or timeout is not.
				error: signal?.aborted ? "aborted" : "call_failed",
				message: guarded.outputGuard ? "output truncated; see outputGuard.fullOutputPath" : message,
			},
		};
	} finally {
		if (uiSession?.reused) {
			uiSession.close();
		}
		state.manager.decrementInFlight(serverName);
		state.manager.touch(serverName);
	}
}
