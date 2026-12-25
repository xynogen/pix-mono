import { createHash } from "@xynogen/pix-runtime/crypto";
import { getErrorMessage } from "@xynogen/pix-runtime/errors";
import type {
	AgentToolResult,
	AgentToolUpdateCallback,
	ExtensionContext,
} from "@xynogen/pix-runtime/host";
import { throwIfAborted } from "./abort.ts";
import { attemptAutoAuth, getAuthRequiredMessage } from "./auto-auth.ts";
import { callMcpTool } from "./call-tool.ts";
import { getFailureAgeSeconds, lazyConnect } from "./init.ts";
import type { MetadataCache } from "./metadata-cache.ts";
import { isServerCacheValid } from "./metadata-cache.ts";
import { resourceNameToToolName } from "./resource-tools.ts";
import type { McpExtensionState } from "./state.ts";
import type { DirectToolSpec, McpConfig } from "./types.ts";
import { formatToolName, isDirectTool, isToolHidden } from "./types.ts";
import { truncateAtWord } from "./utils.ts";

const BUILTIN_NAMES = new Set(["read", "bash", "edit", "write", "grep", "find", "ls", "mcp"]);
// ponytail: Dedup per process. A reload resets it, so one warning shows per load.
const warnedSkips = new Set<string>();
let pendingSkips: string[] = [];

export function noteSkippedDirectTool(name: string): void {
	if (warnedSkips.has(name)) return;
	warnedSkips.add(name);
	pendingSkips.push(name);
}

/** Drain skipped direct-tool names. The caller shows them on a TUI-safe surface. */
export function takeSkippedDirectTools(): string[] {
	const out = pendingSkips;
	pendingSkips = [];
	return out;
}

export function resolveDirectTools(
	config: McpConfig,
	cache: MetadataCache | null,
	prefix: "server" | "none" | "short",
	envOverride?: string[],
	selectAll = false,
): DirectToolSpec[] {
	const specs: DirectToolSpec[] = [];
	if (!cache) return specs;

	const seenNames = new Set<string>();

	const envServers = new Set<string>();
	const envTools = new Map<string, Set<string>>();
	if (envOverride) {
		for (let item of envOverride) {
			item = item.replace(/\/+$/, "");
			if (item.includes("/")) {
				const [server, tool] = item.split("/", 2);
				if (server && tool) {
					if (!envTools.has(server)) envTools.set(server, new Set());
					envTools.get(server)!.add(tool);
				} else if (server) {
					envServers.add(server);
				}
			} else if (item) {
				envServers.add(item);
			}
		}
	}

	const globalDirect = config.settings?.directTools;

	for (const [serverName, definition] of Object.entries(config.mcpServers)) {
		const serverCache = cache.servers[serverName];
		if (!serverCache || !isServerCacheValid(serverCache, definition)) continue;

		// MCP_DIRECT_TOOLS wins over config. Without it, exposure wins over legacy directTools.
		let isSelected: (name: string) => boolean;
		if (selectAll) {
			isSelected = () => true;
		} else if (envOverride) {
			const tools = envTools.get(serverName);
			if (!envServers.has(serverName) && !tools) continue;
			isSelected = (name) => envServers.has(serverName) || !!tools?.has(name);
		} else {
			const legacy = definition.directTools ?? globalDirect;
			if (!legacy && !definition.exposure && !definition.toolExposure) continue;
			isSelected = (name) => isDirectTool(definition, name, legacy);
		}

		// Servers may list tools in any order between connects. A stable order keeps
		// the declared tools, and so the provider's prompt cache prefix, unchanged.
		const tools = [...(serverCache.tools ?? [])].sort((a, b) =>
			a.name < b.name ? -1 : a.name > b.name ? 1 : 0,
		);
		for (const tool of tools) {
			if (!isSelected(tool.name)) continue;
			if (isToolHidden(tool.name, serverName, prefix, definition)) continue;
			const prefixedName = capToolName(
				formatToolName(tool.name, serverName, prefix),
				`${serverName}\0${tool.name}`,
			);
			if (BUILTIN_NAMES.has(prefixedName)) {
				noteSkippedDirectTool(prefixedName);
				continue;
			}
			if (seenNames.has(prefixedName)) {
				noteSkippedDirectTool(prefixedName);
				continue;
			}
			seenNames.add(prefixedName);
			specs.push({
				serverName,
				originalName: tool.name,
				prefixedName,
				description: tool.description ?? "",
				inputSchema: tool.inputSchema,
				uiResourceUri: tool.uiResourceUri,
				uiStreamMode: tool.uiStreamMode,
			});
		}

		if (definition.exposeResources === true) {
			for (const resource of serverCache.resources ?? []) {
				const baseName = `get_${resourceNameToToolName(resource.name)}`;
				if (!isSelected(baseName)) continue;
				if (isToolHidden(baseName, serverName, prefix, definition)) continue;
				const prefixedName = capToolName(
					formatToolName(baseName, serverName, prefix),
					`${serverName}\0${baseName}`,
				);
				if (BUILTIN_NAMES.has(prefixedName)) {
					noteSkippedDirectTool(prefixedName);
					continue;
				}
				if (seenNames.has(prefixedName)) {
					noteSkippedDirectTool(prefixedName);
					continue;
				}
				seenNames.add(prefixedName);
				specs.push({
					serverName,
					originalName: baseName,
					prefixedName,
					description: resource.description ?? `Read resource: ${resource.uri}`,
					resourceUri: resource.uri,
				});
			}
		}
	}

	return specs;
}

export function resolveCodemodeTools(
	config: McpConfig,
	cache: MetadataCache | null,
): DirectToolSpec[] {
	// ponytail: Reuse direct-tool metadata and execution. Raw CallToolResult needs an outputSchema later.
	const specs = resolveDirectTools(config, cache, "server", undefined, true);
	// Codemode turns every non-identifier char into `_`. Names that sanitize alike would call the
	// wrong tool, so all of them get a hash suffix (Pi's built-in MCP rule, independent of order).
	const plain = specs.map((spec) => codemodeToolName(spec.serverName, spec.originalName));
	return specs.map((spec, i) => {
		const name = plain[i] as string;
		const collides = plain.indexOf(name) !== plain.lastIndexOf(name);
		const instructions = cache?.servers[spec.serverName]?.instructions?.trim();
		// Pi rule: the configured description, else the first line of the server instructions.
		const serverDescription = serverSummary(
			config.mcpServers[spec.serverName]?.description || instructions,
		);
		return {
			...spec,
			prefixedName: codemodeToolName(spec.serverName, spec.originalName, collides),
			...(serverDescription ? { serverDescription } : {}),
			...(instructions ? { serverInstructions: instructions } : {}),
		};
	});
}

const MAX_TOOL_NAME_LENGTH = 64;

/** `mcp__<server>__<tool>` as a JS identifier, capped at 64 chars with a hash suffix. */
export function codemodeToolName(server: string, tool: string, forceHash = false): string {
	const name = `mcp__${server}__${tool}`.replace(/[^A-Za-z0-9_]/g, "_");
	return capToolName(name, `${server}\0${tool}`, forceHash);
}

/** Providers reject tool names over 64 chars. Cut and add a hash of `key` so names stay unique. */
export function capToolName(name: string, key: string, forceHash = false): string {
	if (name.length <= MAX_TOOL_NAME_LENGTH && !forceHash) return name;
	const hash = createHash("sha256").update(key).digest("hex").slice(0, 8);
	return `${name.slice(0, MAX_TOOL_NAME_LENGTH - hash.length - 1)}_${hash}`;
}

// ponytail: 80 chars keeps the proxy server list short. Raise it if summaries get cut too often.
const SERVER_DESCRIPTION_CHARS = 80;

/** First line of the configured server description, bounded for prompt text. */
export function serverSummary(description: string | undefined): string {
	return truncateAtWord(description?.trim().split("\n", 1)[0] ?? "", SERVER_DESCRIPTION_CHARS);
}

export function getMissingConfiguredDirectToolServers(
	config: McpConfig,
	cache: MetadataCache | null,
): string[] {
	const missing: string[] = [];
	const globalDirect = config.settings?.directTools;

	for (const [serverName, definition] of Object.entries(config.mcpServers)) {
		const hasDirectTools =
			definition.exposure === "direct" ||
			Object.values(definition.toolExposure ?? {}).includes("direct") ||
			(!definition.exposure &&
				(definition.directTools !== undefined ? !!definition.directTools : !!globalDirect));

		if (!hasDirectTools) continue;

		const serverCache = cache?.servers?.[serverName];
		if (!serverCache || !isServerCacheValid(serverCache, definition)) {
			missing.push(serverName);
		}
	}

	return missing;
}

export function buildProxyDescription(
	config: McpConfig,
	cache: MetadataCache | null,
	directSpecs: DirectToolSpec[],
): string {
	const prefix = config.settings?.toolPrefix ?? "server";
	let desc = `MCP gateway for listed services. User names one: use search/server to discover, then tool+args to call. Otherwise use native Pi tools.\n`;

	const directByServer = new Map<string, number>();
	for (const spec of directSpecs) {
		directByServer.set(spec.serverName, (directByServer.get(spec.serverName) ?? 0) + 1);
	}
	if (directByServer.size > 0) {
		const parts = [...directByServer.entries()].map(([server, count]) => `${server} (${count})`);
		desc += `\nDirect tools available (call as normal tools): ${parts.join(", ")}\n`;
	}

	const serverSummaries: string[] = [];
	for (const [serverName, definition] of Object.entries(config.mcpServers)) {
		const entry = cache?.servers?.[serverName];
		const toolCount = (entry?.tools ?? []).filter(
			(tool) => !isToolHidden(tool.name, serverName, prefix, definition),
		).length;
		const resourceCount =
			definition?.exposeResources === true
				? (entry?.resources ?? []).filter((resource) => {
						const baseName = `get_${resourceNameToToolName(resource.name)}`;
						return !isToolHidden(baseName, serverName, prefix, definition);
					}).length
				: 0;
		const totalItems = toolCount + resourceCount;
		if (totalItems === 0) continue;
		const directCount = directByServer.get(serverName) ?? 0;
		const proxyCount = totalItems - directCount;
		if (proxyCount > 0) {
			const summary = serverSummary(definition?.description);
			serverSummaries.push(`${serverName} (${proxyCount} tools)${summary ? `: ${summary}` : ""}`);
		}
	}

	if (serverSummaries.length > 0) {
		// `; ` because server summaries can contain commas.
		desc += `\nServers: ${serverSummaries.join("; ")}\n`;
	}

	desc += `\nModes: tool+args=call; describe=schema; search=find; server=list; connect=refresh; action=auth/UI; empty=status.`;
	desc += ` Args is a JSON object string. Discovery defaults to compact bounded output; use limit or includeSchemas only when needed.`;

	return desc;
}

type DirectToolExecute = (
	toolCallId: string,
	params: Record<string, unknown>,
	signal: AbortSignal | undefined,
	onUpdate: AgentToolUpdateCallback<Record<string, unknown>> | undefined,
	ctx: ExtensionContext,
) => Promise<AgentToolResult<Record<string, unknown>>>;

export function createDirectToolExecutor(
	getState: () => McpExtensionState | null,
	getInitPromise: () => Promise<McpExtensionState> | null,
	spec: DirectToolSpec,
): DirectToolExecute {
	return async function execute(_toolCallId, params, signal) {
		throwIfAborted(signal);
		let state = getState();
		const initPromise = getInitPromise();

		if (!state && initPromise) {
			try {
				state = await initPromise;
			} catch (error) {
				const message = getErrorMessage(error);
				return {
					content: [{ type: "text" as const, text: `MCP initialization failed: ${message}` }],
					details: { error: "init_failed", message },
				};
			}
		}
		if (!state) {
			return {
				content: [{ type: "text" as const, text: "MCP not initialized" }],
				details: { error: "not_initialized" },
			};
		}

		let connected = await lazyConnect(state, spec.serverName, signal);
		let autoAuthAttempted = false;

		if (!connected && state.manager.getConnection(spec.serverName)?.status === "needs-auth") {
			autoAuthAttempted = true;
			const autoAuth = await attemptAutoAuth(state, spec.serverName, "MCP server");
			if (autoAuth.status === "failed") {
				return {
					content: [{ type: "text" as const, text: autoAuth.message }],
					details: { error: "auth_required", server: spec.serverName, message: autoAuth.message },
				};
			}
			if (autoAuth.status === "success") {
				await state.manager.close(spec.serverName);
				state.failureTracker.delete(spec.serverName);
				connected = await lazyConnect(state, spec.serverName, signal);
			}
		}

		if (!connected) {
			const authConnection = state.manager.getConnection(spec.serverName);
			if (authConnection?.status === "needs-auth") {
				const message = getAuthRequiredMessage(state, spec.serverName, "MCP server");
				return {
					content: [{ type: "text" as const, text: message }],
					details: { error: "auth_required", server: spec.serverName, message, autoAuthAttempted },
				};
			}
			const failedAgo = getFailureAgeSeconds(state, spec.serverName);
			return {
				content: [
					{
						type: "text" as const,
						text: `MCP server "${spec.serverName}" not available${failedAgo !== null ? ` (failed ${failedAgo}s ago)` : ""}`,
					},
				],
				details: { error: "server_unavailable", server: spec.serverName },
			};
		}

		const connection = state.manager.getConnection(spec.serverName);
		if (connection?.status !== "connected") {
			return {
				content: [{ type: "text" as const, text: `MCP server "${spec.serverName}" not connected` }],
				details: { error: "not_connected", server: spec.serverName },
			};
		}

		const outcome = await callMcpTool(state, spec.serverName, connection, spec, params, signal, {
			assumeUiOpen: true,
		});
		const { failure } = outcome;
		const server = spec.serverName;
		return {
			content: outcome.content,
			details: failure
				? {
						error: failure.error,
						server,
						...(failure.error === "url_elicitation_required" ? { action: failure.action } : {}),
						...outcome.guardDetails,
					}
				: {
						server,
						...(spec.resourceUri ? { resourceUri: spec.resourceUri } : { tool: spec.originalName }),
						...(outcome.uiOpen ? { uiOpen: true } : {}),
						...outcome.guardDetails,
					},
		};
	};
}
