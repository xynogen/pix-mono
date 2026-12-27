import type { ExtensionAPI } from "@xynogen/pix-runtime/host";
import { Type } from "typebox";
import {
	createDirectToolExecutor,
	noteSkippedDirectTool,
	resolveCodemodeTools,
	resolveDirectTools,
} from "./direct-tools.ts";
import { loadMetadataCache } from "./metadata-cache.ts";
import type { McpExtensionState } from "./state.ts";
import {
	createMcpDirectToolCallRenderer,
	createMcpDirectToolResultRenderer,
} from "./tool-result-renderer.ts";
import type { DirectToolSpec } from "./types.ts";
import { normalizeDirectToolInputSchema, truncateAtWord } from "./utils.ts";

/** Mutable state of one adapter load, shared by the event handlers and tools. */
export interface AdapterSession {
	state: McpExtensionState | null;
	initPromise: Promise<McpExtensionState> | null;
	lifecycleGeneration: number;
	removeLogHandler: (() => void) | undefined;
	restoreSdkDiagnostics: (() => void) | undefined;
	liveDirectSpecs: Map<string, DirectToolSpec>;
	readonly registeredDirectNames: Set<string>;
	/** Raw `MCP_DIRECT_TOOLS` value read at load time. */
	readonly envDirectTools: string | undefined;
}

function registerDirectTool(
	pi: ExtensionAPI,
	session: AdapterSession,
	spec: DirectToolSpec,
	deferred: boolean,
	generation: number,
): void {
	const name = spec.prefixedName;
	const execute = createDirectToolExecutor(
		() => session.state,
		() => null,
		spec,
	);
	(pi.registerTool as (tool: unknown) => unknown)({
		name,
		label: `MCP: ${spec.originalName}`,
		description: spec.description || "(no description)",
		promptSnippet: truncateAtWord(spec.description, 100) || `MCP tool from ${spec.serverName}`,
		exposure: deferred ? "deferred" : "direct",
		namespace: deferred
			? {
					name: spec.serverName,
					...(spec.serverDescription ? { description: spec.serverDescription } : {}),
					...(spec.serverInstructions ? { instructions: spec.serverInstructions } : {}),
				}
			: undefined,
		parameters: Type.Unsafe(normalizeDirectToolInputSchema(spec.inputSchema)),
		async execute(...args: Parameters<typeof execute>) {
			if (generation !== session.lifecycleGeneration)
				throw new Error(`MCP tool "${name}" belongs to a stale session`);
			if (session.initPromise) await session.initPromise;
			if (
				generation !== session.lifecycleGeneration ||
				!session.state ||
				session.liveDirectSpecs.get(name) !== spec
			) {
				throw new Error(
					`MCP tool "${name}" is no longer available; rediscover tools before retrying`,
				);
			}
			return execute(...args);
		},
		renderShell: "self",
		renderCall: createMcpDirectToolCallRenderer(`mcp ${spec.originalName} @ ${spec.serverName}`),
		renderResult: createMcpDirectToolResultRenderer(
			`mcp ${spec.originalName} @ ${spec.serverName}`,
		),
	});
}

export function syncDirectTools(
	pi: ExtensionAPI,
	session: AdapterSession,
	specs: DirectToolSpec[],
	codemodeSpecs: DirectToolSpec[] = [],
): void {
	const { registeredDirectNames } = session;
	const codemodeNames = new Set(codemodeSpecs.map((spec) => spec.prefixedName));
	const active = new Set(pi.getActiveTools());
	const otherNames = new Set(
		pi
			.getAllTools()
			.filter((tool) => !registeredDirectNames.has(tool.name))
			.map((tool) => tool.name),
	);
	const next = new Map<string, DirectToolSpec>();
	const generation = session.lifecycleGeneration;
	for (const spec of [...specs, ...codemodeSpecs]) {
		const name = spec.prefixedName;
		if (otherNames.has(name)) {
			noteSkippedDirectTool(name);
			continue;
		}
		const previous = session.liveDirectSpecs.get(name);
		if (previous && JSON.stringify(previous) === JSON.stringify(spec)) {
			next.set(name, previous);
			continue;
		}
		next.set(name, spec);
		registerDirectTool(pi, session, spec, codemodeNames.has(name), generation);
		if (!registeredDirectNames.has(name) && !codemodeNames.has(name)) active.add(name);
		registeredDirectNames.add(name);
	}
	session.liveDirectSpecs = next;
	// ponytail: Pi has no unregisterTool; deactivate tombstones and reject stale executors.
	// Remove registrations too when the host adds an unregister API.
	pi.setActiveTools(
		[...active].filter(
			(name) => !codemodeNames.has(name) && (!registeredDirectNames.has(name) || next.has(name)),
		),
	);
}

export function refreshDirectTools(
	pi: ExtensionAPI,
	session: AdapterSession,
	currentState: McpExtensionState,
): void {
	const envRaw = session.envDirectTools;
	syncDirectTools(
		pi,
		session,
		envRaw === "__none__"
			? []
			: resolveDirectTools(
					currentState.config,
					loadMetadataCache(),
					currentState.config.settings?.toolPrefix ?? "server",
					envRaw
						?.split(",")
						.map((s) => s.trim())
						.filter(Boolean),
				),
		resolveCodemodeTools(currentState.config, loadMetadataCache()),
	);
}
