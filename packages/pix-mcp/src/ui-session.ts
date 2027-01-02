import type { CallToolResult } from "@modelcontextprotocol/client";
import { randomUUID } from "@xynogen/pix-runtime/crypto";
import { getErrorMessage } from "@xynogen/pix-runtime/errors";
import { isGlimpseAvailable, openGlimpseWindow } from "./glimpse-ui.ts";
import { logger } from "./logger.ts";
import { isUrlElicitationRequired } from "./sdk.ts";
import type { McpExtensionState } from "./state.ts";
import {
	extractUiPromptText,
	UI_STREAM_HOST_CONTEXT_KEY,
	UI_STREAM_REQUEST_META_KEY,
	UI_STREAM_STRUCTURED_CONTENT_KEY,
	type UiHostContext,
	type UiMessageParams,
	type UiModelContextParams,
	type UiStreamMode,
} from "./types.ts";
import { startUiServer, type UiServerHandle, type UiServerOptions } from "./ui-server.ts";

let activeGlimpseWindow: { close(): void } | null = null;

interface UiSessionRequest {
	serverName: string;
	toolName: string;
	toolArgs: Record<string, unknown>;
	uiResourceUri: string;
	streamMode?: UiStreamMode;
}

export interface UiSessionRuntime {
	serverName: string;
	toolName: string;
	reused: boolean;
	streamId?: string;
	streamToken?: string;
	streamMode?: UiStreamMode;
	requestMeta?: Record<string, unknown>;
	url: string;
	isActive: () => boolean;
	sendToolResult: (result: CallToolResult) => void;
	sendResultPatch: (result: CallToolResult) => void;
	sendToolCancelled: (reason: string) => void;
	close: (reason?: string) => void;
}

const MAX_COMPLETED_SESSIONS = 10;

export function withStreamEnvelope(
	result: CallToolResult,
	streamId: string | undefined,
	sequence: number,
): CallToolResult {
	if (!streamId) {
		return result;
	}

	const raw: unknown = result.structuredContent;
	const isRecord = typeof raw === "object" && raw !== null && !Array.isArray(raw);
	// MCP 2026-07-28 allows arrays, null and primitives. The envelope needs an object, so pass
	// those through untouched instead of replacing the server's data with `{}`.
	if (raw !== undefined && !isRecord) return result;
	const structuredContent: Record<string, unknown> = isRecord
		? { ...(raw as Record<string, unknown>) }
		: {};

	const rawEnvelope = structuredContent[UI_STREAM_STRUCTURED_CONTENT_KEY];
	const envelope =
		rawEnvelope && typeof rawEnvelope === "object" && !Array.isArray(rawEnvelope)
			? { ...(rawEnvelope as Record<string, unknown>) }
			: {
					frameType: "final",
					phase: "settled",
					status: result.isError ? "error" : "ok",
				};

	structuredContent[UI_STREAM_STRUCTURED_CONTENT_KEY] = {
		...envelope,
		streamId,
		sequence,
	};

	return {
		...result,
		structuredContent,
	};
}

async function openInBrowser(state: McpExtensionState, url: string): Promise<void> {
	try {
		await state.openBrowser(url);
	} catch (error) {
		const message = getErrorMessage(error);
		state.ui?.notify(`MCP UI browser open failed: ${message}`, "warning");
		state.ui?.notify(`Open manually: ${url}`, "info");
	}
}

type SessionLog = ReturnType<typeof logger.child>;

/** One call's stream ids and liveness, shared by its runtime, server callbacks and viewer. */
function createSession(mode: UiStreamMode | undefined) {
	return {
		mode,
		id: mode ? randomUUID() : undefined,
		token: mode ? randomUUID() : undefined,
		active: true,
	};
}

type UiSession = ReturnType<typeof createSession>;

function removeStreamListener(state: McpExtensionState, session: UiSession): void {
	if (session.token) {
		state.manager.removeUiStreamListener(session.token);
	}
}

function closeGlimpseWindow(): void {
	if (activeGlimpseWindow) {
		activeGlimpseWindow.close();
		activeGlimpseWindow = null;
	}
}

/**
 * Register the stream listener and build the runtime for one call on `handle`.
 * A `reused` handle belongs to an earlier call: cancel is then a tool result, and
 * close only detaches this call. Otherwise both act on the server itself.
 */
function createSessionRuntime(
	state: McpExtensionState,
	request: UiSessionRequest,
	handle: UiServerHandle,
	session: UiSession,
	reused: boolean,
): UiSessionRuntime {
	let nextStreamSequence = 0;
	const isActive = () => session.active && state.uiServer === handle;
	const envelope = (result: CallToolResult) => {
		nextStreamSequence += 1;
		return withStreamEnvelope(result, session.id, nextStreamSequence);
	};
	const sendToolResult = (result: CallToolResult) => {
		if (isActive()) handle.sendToolResult(envelope(result));
	};
	const sendResultPatch = (result: CallToolResult) => {
		if (isActive()) handle.sendResultPatch(envelope(result));
	};

	if (session.token) {
		state.manager.registerUiStreamListener(session.token, (serverName, notification) => {
			if (serverName === request.serverName) {
				sendResultPatch(notification.result as CallToolResult);
			}
		});
	}

	return {
		serverName: request.serverName,
		toolName: request.toolName,
		reused,
		streamId: session.id,
		streamToken: session.token,
		streamMode: session.mode,
		requestMeta: session.token ? { [UI_STREAM_REQUEST_META_KEY]: session.token } : undefined,
		url: handle.url,
		isActive,
		sendToolResult,
		sendResultPatch,
		sendToolCancelled: (reason: string) => {
			if (!isActive()) return;
			if (reused) {
				sendToolResult({ isError: true, content: [{ type: "text", text: reason }] });
			} else {
				handle.sendToolCancelled(reason);
			}
		},
		close: (reason?: string) => {
			session.active = false;
			removeStreamListener(state, session);
			if (!reused) handle.close(reason);
		},
	};
}

/** Hand a prompt, intent or notification from the UI to the agent or the user. */
function forwardUiMessage(
	state: McpExtensionState,
	request: UiSessionRequest,
	params: UiMessageParams,
	log: SessionLog,
): void {
	const sendToAgent = (customType: string, text: string, display: string, details: object) => {
		state.sendMessage?.(
			{
				customType,
				content: [{ type: "text", text }],
				display,
				details: { server: request.serverName, tool: request.toolName, ...details },
			},
			{ triggerTurn: true },
		);
	};
	const from = `from ${request.serverName} UI`;

	const prompt = extractUiPromptText(params);
	if (prompt) {
		if (state.sendMessage) {
			const text = `User sent prompt ${from}: "${prompt}"`;
			sendToAgent("mcp-ui-prompt", text, `UI Prompt: ${prompt}`, { prompt });
			log.debug("Triggered agent turn for UI prompt", { prompt: prompt.slice(0, 50) });
		}
	} else if (params.type === "intent" || params.intent) {
		const intent = params.intent ?? "";
		const intentParams = params.params;
		if (intent && state.sendMessage) {
			const paramsStr = intentParams ? ` ${JSON.stringify(intentParams)}` : "";
			const text = `User triggered intent ${from}: ${intent}${paramsStr}`;
			const details = { intent, params: intentParams };
			sendToAgent("mcp-ui-intent", text, `UI Intent: ${intent}`, details);
			log.debug("Triggered agent turn for UI intent", { intent });
		}
	} else if (params.type === "notify" || params.message) {
		const text = params.message ?? "";
		if (text && state.ui) {
			state.ui.notify(`[${request.serverName}] ${text}`, "info");
		}
	}
}

/** Keep what the closed UI produced, then release the server slot and window. */
function finishUiSession(
	state: McpExtensionState,
	handle: UiServerHandle,
	reason: string,
	log: SessionLog,
): void {
	const messages = handle.getSessionMessages();
	const stream = handle.getStreamSummary();
	const hasContent =
		messages.prompts.length > 0 ||
		messages.intents.length > 0 ||
		messages.notifications.length > 0 ||
		!!stream;

	if (hasContent) {
		state.completedUiSessions.push({
			serverName: handle.serverName,
			toolName: handle.toolName,
			completedAt: new Date(),
			reason,
			messages,
			stream,
		});

		while (state.completedUiSessions.length > MAX_COMPLETED_SESSIONS) {
			state.completedUiSessions.shift();
		}

		log.debug("Session completed", {
			reason,
			prompts: messages.prompts.length,
			intents: messages.intents.length,
			notifications: messages.notifications.length,
			streamFrames: stream?.frames ?? 0,
		});
	}

	state.uiServer = null;
	closeGlimpseWindow();
}

async function startSessionServer(
	state: McpExtensionState,
	request: UiSessionRequest,
	resource: UiServerOptions["resource"],
	session: UiSession,
	log: SessionLog,
): Promise<UiServerHandle> {
	const hostContext: UiHostContext | undefined =
		session.mode && session.id
			? {
					[UI_STREAM_HOST_CONTEXT_KEY]: {
						mode: session.mode,
						streamId: session.id,
						intermediateResultPatches: session.mode === "stream-first",
						partialInput: false,
					},
				}
			: undefined;

	// Not a const: onComplete can run before startUiServer returns, or after it fails.
	let handle: UiServerHandle | null = null;
	handle = await startUiServer({
		serverName: request.serverName,
		toolName: request.toolName,
		toolArgs: session.mode === "stream-first" ? {} : request.toolArgs,
		resource,
		manager: state.manager,
		consentManager: state.consentManager,
		hostContext,

		onMessage: (params: UiMessageParams) => forwardUiMessage(state, request, params, log),

		onContextUpdate: (params: UiModelContextParams) => {
			log.debug("Model context update from UI", {
				hasContent: !!params.content,
				hasStructured: !!params.structuredContent,
			});
		},

		onComplete: (reason: string) => {
			session.active = false;
			removeStreamListener(state, session);
			if (handle && state.uiServer === handle) {
				finishUiSession(state, handle, reason, log);
			}
		},
	});
	return handle;
}

/** Show the UI in a Glimpse window when wanted and possible, else in the browser. */
async function openViewer(
	state: McpExtensionState,
	request: UiSessionRequest,
	handle: UiServerHandle,
	session: UiSession,
	log: SessionLog,
): Promise<void> {
	const glimpseDetected = isGlimpseAvailable();
	const viewerPref = process.env.MCP_UI_VIEWER?.toLowerCase();
	const useGlimpse = viewerPref === "glimpse" || (viewerPref !== "browser" && glimpseDetected);

	if (!useGlimpse) {
		await openInBrowser(state, handle.url);
		return;
	}
	try {
		const glimpseHtml = `<!DOCTYPE html><html><head><meta charset="utf-8"><style>body{margin:0;padding:0;width:100vw;height:100vh;overflow:hidden}iframe{width:100%;height:100%;border:none}</style></head><body><iframe src="${handle.url}"></iframe></body></html>`;
		activeGlimpseWindow = await openGlimpseWindow(glimpseHtml, {
			title: `MCP · ${request.serverName} · ${request.toolName}`,
			width: 1000,
			height: 800,
			onClosed: () => {
				if (session.active) handle.close("glimpse-closed");
			},
		});
	} catch (error) {
		log.debug("Glimpse unavailable, using browser", {
			error: getErrorMessage(error),
		});
		await openInBrowser(state, handle.url);
	}
}

/** Start a server, replacing any open UI, and open a viewer on it. */
async function openUiSession(
	state: McpExtensionState,
	request: UiSessionRequest,
	log: SessionLog,
): Promise<UiSessionRuntime> {
	const resource = await state.uiResourceHandler.readUiResource(
		request.serverName,
		request.uiResourceUri,
	);

	if (state.uiServer) {
		state.uiServer.close("replaced");
		state.uiServer = null;
	}
	closeGlimpseWindow();

	const session = createSession(request.streamMode);
	const handle = await startSessionServer(state, request, resource, session, log);
	const runtime = createSessionRuntime(state, request, handle, session, false);
	state.uiServer = handle;
	await openViewer(state, request, handle, session, log);
	return runtime;
}

export async function maybeStartUiSession(
	state: McpExtensionState,
	request: UiSessionRequest,
): Promise<UiSessionRuntime | null> {
	const log = logger.child({
		component: "UiSession",
		server: request.serverName,
		tool: request.toolName,
	});

	try {
		const open = state.uiServer;
		if (open && open.serverName === request.serverName && open.toolName === request.toolName) {
			const session = createSession(request.streamMode);
			open.sendToolInput(request.toolArgs);
			return createSessionRuntime(state, request, open, session, true);
		}
		return await openUiSession(state, request, log);
	} catch (error) {
		if (isUrlElicitationRequired(error)) throw error;
		const message = getErrorMessage(error);
		log.error("Failed to start UI session", error instanceof Error ? error : undefined);
		state.ui?.notify(
			`MCP UI unavailable for ${request.toolName} (${request.serverName}): ${message}`,
			"warning",
		);
		return null;
	}
}
