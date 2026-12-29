/**
 * connect.ts — the one way to get a usable server connection: reuse, backoff, connect,
 * needs-auth, auto-auth, reconnect and metadata publication. Callers only word the failure.
 */

import { getErrorMessage } from "@xynogen/pix-runtime/errors";
import { attemptAutoAuth } from "./auto-auth.ts";
import { logger } from "./logger.ts";
import {
	getFailureAgeSeconds,
	updateMetadataCache,
	updateServerMetadata,
	updateStatusBar,
} from "./server-status.ts";
import type { McpExtensionState } from "./state.ts";
import type { ServerDefinition } from "./types.ts";

export type Connection = NonNullable<ReturnType<McpExtensionState["manager"]["getConnection"]>>;

export type ConnectFailure =
	| { reason: "auth_required"; autoAuthAttempted: boolean }
	| { reason: "auth_failed"; message: string }
	| { reason: "backoff"; failedAgo: number }
	| { reason: "not_configured" }
	| { reason: "connect_failed" | "aborted"; message: string };

type Failed = { ok: false } & ConnectFailure;

type ConnectResult =
	/** `authed`: auto-auth succeeded on the way. */
	{ ok: true; connection: Connection; authed: boolean } | Failed;

/**
 * Make the connect function for one request. Auto-auth runs at most once per request,
 * across every server that request tries; without `label` it never runs.
 */
export function serverConnector(
	state: McpExtensionState,
	signal?: AbortSignal,
	label?: "MCP server" | "Server",
) {
	let autoAuthAttempted = false;

	/** `null` means auth succeeded and the server is closed, ready to reconnect. */
	async function authorize(serverName: string): Promise<Failed | null> {
		if (label && !autoAuthAttempted) {
			autoAuthAttempted = true;
			const autoAuth = await attemptAutoAuth(state, serverName, label);
			if (autoAuth.status === "failed") {
				return { ok: false, reason: "auth_failed", message: autoAuth.message };
			}
			if (autoAuth.status === "success") {
				await state.manager.close(serverName);
				return null;
			}
		}
		return { ok: false, reason: "auth_required", autoAuthAttempted };
	}

	/**
	 * `replacement` is an explicit connect: close what is there, ignore the failure backoff
	 * and connect with this definition.
	 */
	return async function ensureConnection(
		serverName: string,
		replacement?: ServerDefinition,
	): Promise<ConnectResult> {
		let authed = false;
		if (!replacement) {
			const existing = state.manager.getConnection(serverName);
			if (existing?.status === "connected") {
				updateServerMetadata(state, serverName);
				return { ok: true, connection: existing, authed };
			}
			if (existing?.status === "needs-auth") {
				const failure = await authorize(serverName);
				if (failure) return failure;
				authed = true;
				state.failureTracker.delete(serverName);
			}
			const failedAgo = getFailureAgeSeconds(state, serverName);
			if (failedAgo !== null) return { ok: false, reason: "backoff", failedAgo };
		}

		const definition = replacement ?? state.config.mcpServers[serverName];
		if (!definition) return { ok: false, reason: "not_configured" };

		try {
			state.ui?.setStatus("mcp", `MCP: connecting to ${serverName}...`);
			// Explicit connect is recovery: replace stale transport/server state instead of reusing it.
			if (replacement) await state.manager.close(serverName);
			let connection = await state.manager.connect(serverName, definition, signal);
			if (connection.status === "needs-auth") {
				const failure = await authorize(serverName);
				if (failure) return failure;
				authed = true;
				if (!replacement) state.failureTracker.delete(serverName);
				connection = await state.manager.connect(serverName, definition, signal);
				if (connection.status === "needs-auth") {
					return { ok: false, reason: "auth_required", autoAuthAttempted };
				}
			}
			state.failureTracker.delete(serverName);
			updateServerMetadata(state, serverName);
			updateMetadataCache(state, serverName);
			state.onToolMetadataChanged?.();
			updateStatusBar(state);
			return { ok: true, connection, authed };
		} catch (error) {
			const message = getErrorMessage(error);
			const aborted = signal?.aborted === true;
			if (!aborted) {
				state.failureTracker.set(serverName, Date.now());
				if (!replacement) logger.debug(`MCP: lazy connect failed for ${serverName}: ${message}`);
			}
			updateStatusBar(state);
			return { ok: false, reason: aborted ? "aborted" : "connect_failed", message };
		}
	};
}
