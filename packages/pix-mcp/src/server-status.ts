// server-status.ts - Publishes a server's state: tool metadata, cache, status bar and failure backoff

import { paint } from "@xynogen/pix-pretty/host-ui";
import {
	computeServerHash,
	type ServerCacheEntry,
	saveMetadataCache,
	serializeResources,
	serializeTools,
} from "./metadata-cache.ts";
import type { McpExtensionState } from "./state.ts";
import { buildToolMetadata } from "./tool-metadata.ts";

const FAILURE_BACKOFF_MS = 60 * 1000;

export function updateServerMetadata(state: McpExtensionState, serverName: string): void {
	const connection = state.manager.getConnection(serverName);
	if (connection?.status !== "connected") return;

	const definition = state.config.mcpServers[serverName];
	if (!definition) return;

	const prefix = state.config.settings?.toolPrefix ?? "server";

	const { metadata } = buildToolMetadata(
		connection.tools,
		connection.resources,
		definition,
		serverName,
		prefix,
	);
	state.toolMetadata.set(serverName, metadata);
}

export function updateMetadataCache(state: McpExtensionState, serverName: string): void {
	const connection = state.manager.getConnection(serverName);
	if (connection?.status !== "connected") return;

	const definition = state.config.mcpServers[serverName];
	if (!definition) return;

	const configHash = computeServerHash(definition);
	const tools = serializeTools(connection.tools);
	const resources =
		definition.exposeResources === true ? serializeResources(connection.resources) : [];

	const instructions = connection.client.getInstructions?.()?.trim();
	const entry: ServerCacheEntry = {
		configHash,
		tools,
		resources,
		...(instructions ? { instructions } : {}),
		cachedAt: Date.now(),
	};

	saveMetadataCache({ version: 1, servers: { [serverName]: entry } });
}

export function flushMetadataCache(state: McpExtensionState): void {
	for (const [name, connection] of state.manager.getAllConnections()) {
		if (connection.status === "connected") {
			updateMetadataCache(state, name);
		}
	}
}

export function updateStatusBar(state: McpExtensionState): void {
	const ui = state.ui;
	if (!ui) return;
	const total = Object.keys(state.config.mcpServers).length;
	if (total === 0) {
		ui.setStatus("mcp", undefined);
		return;
	}
	const connectedCount = state.manager.getAllConnections().size;
	const text = `MCP: ${connectedCount}/${total} servers`;
	ui.setStatus("mcp", paint({ mode: state.mode, ui }, "accent", text));
}

export function getFailureAgeSeconds(state: McpExtensionState, serverName: string): number | null {
	const failedAt = state.failureTracker.get(serverName);
	if (!failedAt) return null;
	const ageMs = Date.now() - failedAt;
	if (ageMs > FAILURE_BACKOFF_MS) return null;
	return Math.round(ageMs / 1000);
}
