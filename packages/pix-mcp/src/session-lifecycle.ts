import { pluralize } from "@xynogen/pix-pretty/text";
import { showTransientError, showTransientMessage } from "@xynogen/pix-pretty/transient-error";
import { getErrorMessage } from "@xynogen/pix-runtime/errors";
import type { ExtensionAPI, ExtensionContext } from "@xynogen/pix-runtime/host";
import { takeUnsupportedConfigNotes } from "./config.ts";
import { type AdapterSession, refreshDirectTools, syncDirectTools } from "./direct-tool-sync.ts";
import { resolveCodemodeTools, takeSkippedDirectTools } from "./direct-tools.ts";
import { initializeMcp } from "./init.ts";
import { logger, routeSdkDiagnostics } from "./logger.ts";
import { shutdownOAuth } from "./mcp-auth-flow.ts";
import type { loadMetadataCache } from "./metadata-cache.ts";
import { flushMetadataCache, updateStatusBar } from "./server-status.ts";
import type { McpExtensionState } from "./state.ts";
import type { DirectToolSpec, McpConfig } from "./types.ts";

/** Direct tools known at load time, registered again at each session start. */
export interface StartupTools {
	config: McpConfig;
	cache: ReturnType<typeof loadMetadataCache>;
	directSpecs: DirectToolSpec[];
}

// Raw console output clogs the TUI prompt. Batch skips into one transient warning.
// The transient slot shows the newest message only, so both notes share one line.
function reportSkippedDirectTools(ctx: ExtensionContext): void {
	const skipped = takeSkippedDirectTools();
	const ignored = takeUnsupportedConfigNotes();
	const parts = [
		...(skipped.length
			? [
					`skipped ${pluralize(skipped.length, "direct tool")} (name collision): ${skipped.join(", ")}`,
				]
			: []),
		...(ignored.length ? [`ignored mcp.json values: ${ignored.join(", ")}`] : []),
	];
	if (parts.length === 0) return;
	const message = `MCP: ${parts.join("; ")}`;
	if (ctx.hasUI) showTransientMessage(ctx.ui, message, "warning");
	else console.warn(message);
}

async function shutdownState(
	currentState: McpExtensionState | null,
	reason: string,
): Promise<void> {
	if (!currentState) return;

	if (currentState.uiServer) {
		currentState.uiServer.close(reason);
		currentState.uiServer = null;
	}

	let flushError: unknown;
	try {
		flushMetadataCache(currentState);
	} catch (error) {
		flushError = error;
	}

	try {
		await currentState.lifecycle.gracefulShutdown();
	} catch (error) {
		if (flushError) {
			logger.warn(
				`MCP: graceful shutdown failed after metadata flush error: ${getErrorMessage(error)}`,
			);
		} else {
			throw error;
		}
	}

	if (flushError) {
		throw flushError;
	}
}

/** Show MCP warnings and errors in the session UI instead of on the console. */
function routeLogs(session: AdapterSession, ctx: ExtensionContext): void {
	session.removeLogHandler?.();
	session.restoreSdkDiagnostics?.();
	logger.setConsoleOutput(!ctx.hasUI);
	session.removeLogHandler = ctx.hasUI
		? logger.addHandler((entry) => {
				if (entry.level !== "warn" && entry.level !== "error") return;
				const message = entry.error
					? `${entry.message}: ${getErrorMessage(entry.error)}`
					: entry.message;
				showTransientMessage(ctx.ui, message, entry.level === "warn" ? "warning" : "error");
			})
		: undefined;
	session.restoreSdkDiagnostics = ctx.hasUI ? routeSdkDiagnostics() : undefined;
}

/** Adopt the init result, or clean it up when a newer session replaced this one. */
function watchInit(
	pi: ExtensionAPI,
	session: AdapterSession,
	ctx: ExtensionContext,
	promise: Promise<McpExtensionState>,
	generation: number,
): void {
	promise
		.then(async (nextState) => {
			if (generation !== session.lifecycleGeneration || session.initPromise !== promise) {
				try {
					await shutdownState(nextState, "stale_session_start");
				} catch (error) {
					logger.warn(`MCP: failed to clean stale session state: ${getErrorMessage(error)}`);
				}
				return;
			}

			session.state = nextState;
			nextState.onToolMetadataChanged = () => {
				if (generation !== session.lifecycleGeneration || session.state !== nextState) return;
				refreshDirectTools(pi, session, nextState);
				reportSkippedDirectTools(ctx);
			};
			nextState.onToolMetadataChanged();
			updateStatusBar(nextState);
			session.initPromise = null;
		})
		.catch((err) => {
			if (generation !== session.lifecycleGeneration) {
				return;
			}
			if (session.initPromise !== promise && session.initPromise !== null) {
				return;
			}
			const detail = getErrorMessage(err);
			if (ctx.hasUI) showTransientError(ctx.ui, `MCP initialization failed: ${detail}`);
			session.initPromise = null;
		});
}

export async function startSession(
	pi: ExtensionAPI,
	session: AdapterSession,
	startup: StartupTools,
	ctx: ExtensionContext,
): Promise<void> {
	routeLogs(session, ctx);
	const generation = ++session.lifecycleGeneration;
	const previousState = session.state;
	if (previousState) previousState.onToolMetadataChanged = undefined;
	session.state = null;
	session.initPromise = null;
	session.liveDirectSpecs.clear();
	// Tool inventory APIs are unavailable during factory loading.
	syncDirectTools(
		pi,
		session,
		startup.directSpecs,
		resolveCodemodeTools(startup.config, startup.cache),
	);
	reportSkippedDirectTools(ctx);

	try {
		await Promise.all([shutdownState(previousState, "session_restart"), shutdownOAuth()]);
	} catch (error) {
		logger.warn(`MCP: failed to shut down previous session state: ${getErrorMessage(error)}`);
	}

	if (generation !== session.lifecycleGeneration) {
		return;
	}

	const promise = initializeMcp(pi, ctx);
	session.initPromise = promise;

	watchInit(pi, session, ctx, promise, generation);
}

/**
 * The live state, after a pending init. Only `watchInit` adopts a state, so a
 * caller that waited across a restart cannot bring the old session back.
 */
export async function awaitState(session: AdapterSession): Promise<McpExtensionState | null> {
	if (session.state || !session.initPromise) return session.state;
	const generation = session.lifecycleGeneration;
	const state = await session.initPromise;
	if (generation !== session.lifecycleGeneration)
		throw new Error("the MCP session was replaced while it was starting; try again");
	return state;
}

export async function endSession(session: AdapterSession): Promise<void> {
	++session.lifecycleGeneration;
	const currentState = session.state;
	if (currentState) currentState.onToolMetadataChanged = undefined;
	session.state = null;
	session.initPromise = null;
	session.liveDirectSpecs.clear();

	try {
		await Promise.all([shutdownState(currentState, "session_shutdown"), shutdownOAuth()]);
	} catch (error) {
		logger.warn(`MCP: session shutdown cleanup failed: ${getErrorMessage(error)}`);
	} finally {
		session.removeLogHandler?.();
		session.removeLogHandler = undefined;
		session.restoreSdkDiagnostics?.();
		session.restoreSdkDiagnostics = undefined;
		logger.setConsoleOutput(true);
	}
}
