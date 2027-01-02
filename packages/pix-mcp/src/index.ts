import { registerPackageSettings } from "@xynogen/pix-runtime";
import { getErrorMessage } from "@xynogen/pix-runtime/errors";
import type {
	AgentToolUpdateCallback,
	ExtensionAPI,
	ExtensionContext,
	ToolInfo,
} from "@xynogen/pix-runtime/host";
import { once } from "@xynogen/pix-runtime/once";
import { openMcpPanel } from "./commands.ts";
import { loadMcpConfig } from "./config.ts";
import type { AdapterSession } from "./direct-tool-sync.ts";
import {
	buildProxyDescription,
	getMissingConfiguredDirectToolServers,
	resolveDirectTools,
} from "./direct-tools.ts";
import { toolErrorOverride } from "./error-signal.ts";
import { loadMetadataCache } from "./metadata-cache.ts";
import { patchOutBuiltinMcp } from "./patch-builtin.ts";
import { type ProxyParams, parseProxyArgs, proxyParameters, runProxyMode } from "./proxy-tool.ts";
import { awaitState, endSession, type StartupTools, startSession } from "./session-lifecycle.ts";
import { findToolByName } from "./tool-metadata.ts";
import { renderMcpProxyToolCall, renderMcpToolResult } from "./tool-result-renderer.ts";
import { getConfigPathFromArgv } from "./utils.ts";

export default function mcpAdapter(pi: ExtensionAPI) {
	once(pi, "pix-mcp", () => register(pi));
}

/** Read config and cache once at load, and pick the direct tools to register. */
function loadStartupTools(
	envRaw: string | undefined,
	configPath: string | undefined,
): StartupTools {
	// Trust is unknown here, so repository config waits for session_start.
	const config = loadMcpConfig(configPath, process.cwd(), {
		project: { pi: false, shared: false },
	});
	const cache = loadMetadataCache();
	const prefix = config.settings?.toolPrefix ?? "server";
	const directSpecs =
		envRaw === "__none__"
			? []
			: resolveDirectTools(
					config,
					cache,
					prefix,
					envRaw
						?.split(",")
						.map((s) => s.trim())
						.filter(Boolean),
				);
	return { config, cache, directSpecs };
}

function registerProxyTool(pi: ExtensionAPI, session: AdapterSession, startup: StartupTools): void {
	const { config, cache, directSpecs } = startup;
	const defaultDiscoveryLimit = config.settings?.discoveryLimit;
	const getPiTools = (): ToolInfo[] => pi.getAllTools();

	(pi.registerTool as (tool: unknown) => unknown)({
		name: "mcp",
		label: "MCP",
		description: buildProxyDescription(config, cache, directSpecs),
		promptSnippet: "Discover and call configured MCP tools on demand",
		renderShell: "self",
		renderCall: (...[args, theme, context]: Parameters<typeof renderMcpProxyToolCall>) => {
			for (const [server, metadata] of session.state?.toolMetadata ?? []) {
				if (args.server && args.server !== server) continue;
				const tool = args.tool ? findToolByName(metadata, args.tool) : undefined;
				if (tool) {
					return renderMcpProxyToolCall(
						{ ...args, tool: tool.originalName, server },
						theme,
						context,
					);
				}
			}
			return renderMcpProxyToolCall(args, theme, context);
		},
		parameters: proxyParameters,
		renderResult: renderMcpToolResult,
		async execute(
			_toolCallId: string,
			params: ProxyParams,
			signal: AbortSignal | undefined,
			_onUpdate: AgentToolUpdateCallback<Record<string, unknown>> | undefined,
			_ctx: ExtensionContext,
		) {
			const parsedArgs = parseProxyArgs(params.args);
			let state: Awaited<ReturnType<typeof awaitState>>;
			try {
				state = await awaitState(session);
			} catch (error) {
				const message = getErrorMessage(error);
				return {
					content: [{ type: "text" as const, text: `MCP initialization failed: ${message}` }],
					details: { error: "init_failed", message },
				};
			}
			if (!state) {
				return {
					content: [{ type: "text" as const, text: "MCP not initialized" }],
					details: { error: "not_initialized" },
				};
			}
			return runProxyMode(state, params, parsedArgs, {
				signal,
				getPiTools,
				defaultDiscoveryLimit,
			});
		},
	});
}

function register(pi: ExtensionAPI) {
	// The current load already replaced built-in MCP with this package.
	// Keep the same choice in settings for the next load. Pi's own files are not touched.
	try {
		patchOutBuiltinMcp();
	} catch (error) {
		console.warn(`MCP: could not disable built-in MCP in settings: ${getErrorMessage(error)}`);
	}

	const earlyConfigPath = getConfigPathFromArgv();
	const envDirectTools = process.env.MCP_DIRECT_TOOLS;
	const startup = loadStartupTools(envDirectTools, earlyConfigPath);
	const missingConfiguredDirectToolServers = getMissingConfiguredDirectToolServers(
		startup.config,
		startup.cache,
	);
	const shouldRegisterProxyTool =
		startup.config.settings?.disableProxyTool !== true ||
		startup.directSpecs.length === 0 ||
		missingConfiguredDirectToolServers.length > 0;

	const session: AdapterSession = {
		state: null,
		initPromise: null,
		lifecycleGeneration: 0,
		removeLogHandler: undefined,
		restoreSdkDiagnostics: undefined,
		liveDirectSpecs: new Map(),
		registeredDirectNames: new Set(),
		envDirectTools,
	};

	pi.registerFlag("mcp-config", {
		description: "Path to MCP config file",
		type: "string",
	});

	pi.on("session_start", (_event, ctx) => startSession(pi, session, startup, ctx));
	pi.on("session_shutdown", () => endSession(session));
	// Re-flag returned MCP tool failures so pi registers them as errors (see toolErrorOverride).
	pi.on("tool_result", (event) => toolErrorOverride(event.details));

	registerPackageSettings(pi, {
		id: "pix-mcp",
		label: "MCP",
		open: async (ctx) => {
			const state = await awaitState(session);
			if (!state) throw new Error("MCP not initialized");
			const result = await openMcpPanel(state, pi, ctx, earlyConfigPath);
			if (result?.configChanged) await ctx.reload();
		},
	});

	if (shouldRegisterProxyTool) registerProxyTool(pi, session, startup);
}
