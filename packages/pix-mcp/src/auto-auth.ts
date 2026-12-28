/** auto-auth.ts — OAuth auto-auth shared by the direct tools and the `mcp` proxy. */

import { getErrorMessage } from "@xynogen/pix-runtime/errors";
import { authenticate, supportsOAuth } from "./mcp-auth-flow.ts";
import { panelHint } from "./panel-hint.ts";
import type { McpExtensionState } from "./state.ts";
import { formatAuthRequiredMessage } from "./utils.ts";

type AutoAuthResult =
	| { status: "skipped" }
	| { status: "success" }
	| { status: "failed"; message: string };

/** `label` is how the caller names a server: "MCP server" (direct tools) or "Server" (proxy). */
export function getAuthRequiredMessage(
	state: McpExtensionState,
	serverName: string,
	label: "MCP server" | "Server",
): string {
	return formatAuthRequiredMessage(
		state.config,
		serverName,
		`${label} "${serverName}" requires OAuth authentication. Run mcp({ action: "auth-start", server: "${serverName}" }) to get a browser URL${panelHint(", or open /pix mcp and select the server in an interactive local session")}.`,
	);
}

function getAuthFailedMessage(
	state: McpExtensionState,
	serverName: string,
	message: string,
	label: "MCP server" | "Server",
): string {
	const guidance = state.config.settings?.authRequiredMessage
		? getAuthRequiredMessage(state, serverName, label)
		: `Run mcp({ action: "auth-start", server: "${serverName}" }) to get a browser URL${panelHint(", or open /pix mcp and select the server in an interactive local session")}.`;
	return `OAuth authentication failed for "${serverName}": ${message}. ${guidance}`;
}

export async function attemptAutoAuth(
	state: McpExtensionState,
	serverName: string,
	label: "MCP server" | "Server",
): Promise<AutoAuthResult> {
	if (state.config.settings?.autoAuth !== true) {
		return { status: "skipped" };
	}

	const definition = state.config.mcpServers[serverName];
	if (!definition || !supportsOAuth(definition) || !definition.url) {
		return { status: "skipped" };
	}

	const grantType = definition.oauth
		? (definition.oauth.grantType ?? "authorization_code")
		: "authorization_code";
	if (!state.ui && grantType !== "client_credentials") {
		return { status: "failed", message: getAuthRequiredMessage(state, serverName, label) };
	}

	try {
		await authenticate(serverName, definition.url, definition);
		return { status: "success" };
	} catch (error) {
		return {
			status: "failed",
			message: getAuthFailedMessage(state, serverName, getErrorMessage(error), label),
		};
	}
}
