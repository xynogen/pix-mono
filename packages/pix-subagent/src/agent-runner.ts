/**
 * agent-runner.ts — Core execution engine: creates sessions, runs agents, collects results.
 */

import { basename, dirname, isAbsolute, resolve } from "node:path";
import type { Api, AssistantMessage, Model, ToolCall } from "@xynogen/pix-data/ai";
import { onAbort } from "@xynogen/pix-runtime/abort";
import {
	type AgentSession,
	type AgentSessionEvent,
	createAgentSession,
	DefaultResourceLoader,
	type ExtensionAPI,
	type ExtensionContext,
	type LoadExtensionsResult,
	SessionManager,
	SettingsManager,
} from "@xynogen/pix-runtime/host";
import { agentDir as agentDirPath, expandHome } from "@xynogen/pix-runtime/paths";
import {
	BUILTIN_TOOL_NAMES,
	getAgentConfig,
	getConfig,
	getToolNamesForType,
} from "./agent-types.ts";
import { buildParentContext, extractText } from "./context.ts";
import { DEFAULT_AGENTS } from "./default-agents.ts";
import { detectEnv } from "./env.ts";
import { resolveModel } from "./model-resolver.ts";
import { buildAgentPrompt, type PromptExtras } from "./prompts.ts";
import type { AgentConfig, EnvInfo, SubagentType, ThinkingLevel } from "./types.ts";

/**
 * Tool names registered by THIS extension. Single source of truth so the
 * registration sites (index.ts) and the subagent exclusion list below can't
 * drift apart. These are our own tools, not pi built-ins, so they can't be
 * derived from pi — but they only need defining once.
 */
export const SUBAGENT_TOOL_NAMES = {
	AGENT: "agent",
	CONTROL: "agent_control",
} as const;

/** Names of tools registered by this extension that subagents must NOT inherit. */
const EXCLUDED_TOOL_NAMES = ["agent", "agent_control", "agent_info", "agent_result", "agent_steer"];

/**
 * Canonical name of an extension for `extensions: [...]` allowlist matching.
 * Lowercased — extension names match case-insensitively so `extensions: [Mcp]`
 * resolves the same as `[mcp]`. Tool names within `ext:foo/bar` are not affected.
 * Directory extensions (`foo/index.ts`) resolve to the parent directory name;
 * single-file extensions to the basename minus `.ts`/`.js`.
 */
export function extensionCanonicalName(extPath: string): string {
	const base = basename(extPath);
	const name =
		base === "index.ts" || base === "index.js"
			? basename(dirname(extPath))
			: base.replace(/\.(ts|js)$/, "");
	return name.toLowerCase();
}

/**
 * Classify `extensions: string[]` frontmatter entries for the loader-level filter.
 *
 * An entry is a PATH iff it contains a path separator or starts with `~`; otherwise
 * it is a NAME. `"*"` sets the wildcard flag (keep all default-discovered extensions).
 *
 * Path entries are resolved (`~` expanded, made absolute against `cwd`) into `paths`
 * — and their canonical name is also added to `names`. The loader override matches
 * everything by canonical name, so path-loaded extensions are matched via their name
 * rather than their post-staging `Extension.path`.
 */
export function parseExtensionsSpec(
	entries: string[],
	cwd: string,
): { names: Set<string>; paths: string[]; wildcard: boolean } {
	const names = new Set<string>();
	const paths: string[] = [];
	let wildcard = false;
	for (const entry of entries) {
		if (!entry) continue;
		if (entry === "*") {
			wildcard = true;
			continue;
		}
		const isPathEntry = entry.includes("/") || entry.includes("\\") || entry.startsWith("~");
		if (!isPathEntry) {
			names.add(entry.toLowerCase());
			continue;
		}
		const p = expandHome(entry);
		const abs = isAbsolute(p) ? p : resolve(cwd, p);
		paths.push(abs);
		names.add(extensionCanonicalName(abs));
	}
	return { names, paths, wildcard };
}

/**
 * Parse raw `ext:` selector strings (from the `tools:` CSV) into the set of
 * extension names to keep loaded and a per-extension tool-narrowing map.
 *
 * `ext:foo` → `extNames` has `foo`, no narrowing entry (all of foo's tools).
 * `ext:foo/bar` → `extNames` has `foo`, `narrowing.foo` has `bar` (only `bar`).
 * A name lands in `narrowing` only when a `/tool` form is seen, so a bare
 * `ext:foo` alongside `ext:foo/bar` leaves narrowing in effect (narrowing wins).
 * The split is on the first `/`; extension canonical names never contain `/`.
 */
export function parseExtSelectors(entries: string[]): {
	extNames: Set<string>;
	narrowing: Map<string, Set<string>>;
} {
	const extNames = new Set<string>();
	const narrowing = new Map<string, Set<string>>();
	for (const raw of entries) {
		if (!raw) continue;
		const body = raw.slice("ext:".length);
		const slash = body.indexOf("/");
		// Extension name matches case-insensitively (matches the loader-side canonical
		// name). Tool names are case-preserved — they're matched against pi-mono's
		// registered identifiers, which are case-sensitive.
		const name = (slash === -1 ? body : body.slice(0, slash)).trim().toLowerCase();
		if (!name) continue;
		extNames.add(name);
		if (slash === -1) continue;
		const tool = body.slice(slash + 1).trim();
		if (!tool) continue;
		let set = narrowing.get(name);
		if (!set) {
			set = new Set();
			narrowing.set(name, set);
		}
		set.add(tool);
	}
	return { extNames, narrowing };
}

/** Normalize max turns. undefined or 0 = unlimited, otherwise minimum 1. */
export function normalizeMaxTurns(n: number | undefined): number | undefined {
	if (n == null || n === 0) return undefined;
	return Math.max(1, n);
}

/** Additional turns allowed after the soft limit steer message. */
const GRACE_TURNS = 5;

/** Info about a tool event in the subagent. */
export interface ToolActivity {
	type: "start" | "end";
	toolName: string;
}

export interface RunOptions {
	/** ExtensionAPI instance of the parent session. */
	pi: ExtensionAPI;
	/** Manager-assigned id; suffixes session name to disambiguate parallel spawns (e.g. `Explore#a1b2c3d4`). */
	agentId?: string;
	model?: Model<Api>;
	maxTurns?: number;
	signal?: AbortSignal;
	isolated?: boolean;
	inheritContext?: boolean;
	thinkingLevel?: ThinkingLevel;
	/** Called on tool start/end with activity info. */
	onToolActivity?: (activity: ToolActivity) => void;
	/** Called for config warnings (unknown tool names, extension misconfig). */
	onWarning?: (message: string) => void;
	/** Called on streaming text deltas from the assistant response. */
	onTextDelta?: (delta: string, fullText: string) => void;
	onSessionCreated?: (session: AgentSession) => void;
	/** Called at the end of each agentic turn with the cumulative count. */
	onTurnEnd?: (turnCount: number) => void;
	/**
	 * Called once per assistant message_end with that message's usage delta.
	 * Lets callers maintain a lifetime accumulator that survives compaction
	 * (which replaces session.state.messages and resets stats-derived sums).
	 */
	onAssistantUsage?: (
		usage: { input: number; output: number; cacheWrite: number },
		generationMs: number,
	) => void;
	/**
	 * Called when the session successfully compacts. `tokensBefore` is upstream's
	 * pre-compaction context size estimate. Aborted compactions don't fire.
	 */
	onCompaction?: (info: {
		reason: "manual" | "threshold" | "overflow";
		tokensBefore: number;
	}) => void;
	/**
	 * Caller-supplied tool-name subset — intersected with the resolved builtin+extension
	 * set (never widens). Omit to use the agent type's full default set.
	 */
	allowedToolNames?: string[];
}

/** Intersect resolved tools with caller allowlist. Omitting allow → resolved unchanged. */
export function narrowTools(resolved: string[], allow?: string[]): string[] {
	if (!allow) return resolved;
	const allowed = new Set(allow);
	return resolved.filter((t) => allowed.has(t));
}

export interface RunResult {
	responseText: string;
	session: AgentSession;
	/** True if the agent was hard-aborted (max_turns + grace exceeded). */
	aborted: boolean;
	/** True if the agent was steered to wrap up (hit soft turn limit) but finished in time. */
	steered: boolean;
}

/**
 * Subscribe to a session and collect the last assistant message text.
 * Returns an object with a `getText()` getter and an `unsubscribe` function.
 */
function collectResponseText(session: AgentSession) {
	let text = "";
	const unsubscribe = session.subscribe((event: AgentSessionEvent) => {
		if (event.type === "message_start") {
			text = "";
		}
		if (event.type === "message_update" && event.assistantMessageEvent.type === "text_delta") {
			text += event.assistantMessageEvent.delta;
		}
	});
	return { getText: () => text, unsubscribe };
}

/**
 * Record each child assistant message's usage on the parent session (Pi 1.8+ `appendUsage`), so
 * the parent's cost and session stats include sub-agent spend. The child session is in-memory, so
 * nothing else keeps it. Lives as long as the session, so resumed runs are counted too.
 */
export function reportUsageToParent(session: AgentSession, pi: ExtensionAPI, note: string): void {
	session.subscribe((event: AgentSessionEvent) => {
		if (event.type !== "message_end" || event.message.role !== "assistant") return;
		const { provider, model, usage } = event.message;
		if (!usage) return;
		try {
			pi.appendUsage?.({ kind: "subagent", provider, model, usage, note });
		} catch {
			// Parent ctx went stale (/new, /reload) while a background agent ran: its session is gone.
		}
	});
}

/** Result of the turn-limit subscription returned by `attachTurnLimit`. */
interface TurnLimitHandle {
	unsubscribe: () => void;
	/** True if the agent was hard-aborted (soft limit + grace window exceeded). */
	wasAborted: () => boolean;
	/** True if the soft-limit steer was sent (agent may still finish in time). */
	wasSteered: () => boolean;
}

/**
 * Subscribe to a session's turn/text/tool/usage/compaction events and enforce
 * a soft turn limit + grace abort window. Shared by `runAgent` (initial run)
 * and `resumeAgent` (resumed prompt).
 *
 * Turn counting starts at 0 for each attachment — when resuming, the original
 * run's count is a display stat on the record; re-applying the cap per-resume
 * is the sane semantic (the resumed prompt is a fresh task).
 */
export function attachTurnLimit(
	session: AgentSession,
	options: {
		maxTurns?: number;
		graceTurns?: number;
		onTurnEnd?: (turnCount: number) => void;
		onTextDelta?: (delta: string, fullText: string) => void;
		onToolActivity?: (activity: ToolActivity) => void;
		onAssistantUsage?: (
			usage: { input: number; output: number; cacheWrite: number },
			generationMs: number,
		) => void;
		onCompaction?: (info: {
			reason: "manual" | "threshold" | "overflow";
			tokensBefore: number;
		}) => void;
	},
): TurnLimitHandle {
	let turnCount = 0;
	let softLimitReached = false;
	let aborted = false;
	let currentMessageText = "";
	// Start of the current assistant generation. Set at message_start so the t/s
	// window covers the reasoning phase too (usage.output includes reasoning
	// tokens; a text-delta-only window makes t/s wildly high for thinking models).
	let messageStartAt = 0;
	const effectiveGrace = options.graceTurns ?? GRACE_TURNS;

	const unsubscribe = session.subscribe((event: AgentSessionEvent) => {
		if (event.type === "turn_end") {
			turnCount++;
			options.onTurnEnd?.(turnCount);
			if (options.maxTurns != null) {
				if (!softLimitReached && turnCount >= options.maxTurns) {
					softLimitReached = true;
					session.steer(
						"You have reached your turn limit. Wrap up immediately \u2014 provide your final answer now.",
					);
				} else if (softLimitReached && turnCount >= options.maxTurns + effectiveGrace) {
					aborted = true;
					session.abort();
				}
			}
		}
		if (event.type === "message_start") {
			currentMessageText = "";
			messageStartAt = Date.now();
		}
		if (event.type === "message_update" && event.assistantMessageEvent.type === "text_delta") {
			currentMessageText += event.assistantMessageEvent.delta;
			options.onTextDelta?.(event.assistantMessageEvent.delta, currentMessageText);
		}
		if (event.type === "tool_execution_start") {
			options.onToolActivity?.({ type: "start", toolName: event.toolName });
		}
		if (event.type === "tool_execution_end") {
			options.onToolActivity?.({ type: "end", toolName: event.toolName });
		}
		if (event.type === "message_end" && event.message.role === "assistant") {
			const u = (event.message as AssistantMessage).usage;
			if (u)
				options.onAssistantUsage?.(
					{
						input: u.input ?? 0,
						output: u.output ?? 0,
						cacheWrite: u.cacheWrite ?? 0,
					},
					messageStartAt > 0 ? Date.now() - messageStartAt : 0,
				);
		}
		if (event.type === "compaction_end" && !event.aborted && event.result) {
			options.onCompaction?.({
				reason: event.reason,
				tokensBefore: event.result.tokensBefore,
			});
		}
	});

	return {
		unsubscribe,
		wasAborted: () => aborted,
		wasSteered: () => softLimitReached,
	};
}

/** Get the last assistant text from the completed session history. */
function getLastAssistantText(session: AgentSession): string {
	for (let i = session.messages.length - 1; i >= 0; i--) {
		const msg = session.messages[i];
		// biome-ignore lint/complexity/useOptionalChain: msg may be undefined; optional chain would not skip undefined entries
		if (!msg || msg.role !== "assistant") continue;
		const text = extractText(
			(msg as { content: Parameters<typeof extractText>[0] }).content,
		).trim();
		if (text) return text;
	}
	return "";
}

/**
 * Wire an AbortSignal to abort a session.
 * Returns a cleanup function to remove the listener.
 */
function forwardAbortSignal(session: AgentSession, signal?: AbortSignal): () => void {
	return onAbort(signal, () => {
		void session.abort();
	});
}

/**
 * A subagent spawns mid-task, so a bad `tools:`/`extensions:`/`ext:` entry warns rather than
 * aborts. Misconfigurations caught here:
 *   - a plain `tools:` entry that is not a built-in (extension tools go through `ext:`), so an
 *     unknown name is a typo. Previously a silently broken agent (#75).
 *   - `exclude_extensions` with `extensions: false`: nothing loads, so nothing to exclude.
 *   - an exclude that matches no discovered extension. Compared against the PRE-filter set: an
 *     excluded name absent from the survivors is the exclude working as intended.
 *   - `extensions: [foo]` but foo did not load (typo, failed path, or excluded too).
 *   - `tools: ext:foo` but foo is not loaded. Since v0.9 `ext:` no longer pulls extensions in;
 *     loading is `extensions:`-authoritative.
 */
function warnExtensionConfig(
	warn: ((message: string) => void) | undefined,
	type: string,
	c: {
		builtinToolNames: readonly string[] | undefined;
		noExtensions: boolean;
		excludeNames: Set<string>;
		discoveredNames: Set<string> | undefined;
		keepNames: Set<string>;
		extNames: Set<string>;
		survivingNames: () => Set<string>;
	},
): void {
	if (!warn) return;
	const knownBuiltins = new Set<string>(BUILTIN_TOOL_NAMES);
	for (const name of c.builtinToolNames ?? []) {
		if (!knownBuiltins.has(name))
			warn(`tool "${name}" requested by agent "${type}" is not a known built-in`);
	}
	const hasExcludes = c.excludeNames.size > 0;
	if (hasExcludes && c.noExtensions) {
		warn(`exclude_extensions has no effect for agent "${type}" — extensions: false loads nothing`);
	}
	if (hasExcludes && c.discoveredNames) {
		for (const name of c.excludeNames) {
			if (!c.discoveredNames.has(name))
				warn(
					`exclude_extensions: "${name}" for agent "${type}" did not match any discovered extension`,
				);
		}
	}
	if (c.keepNames.size === 0 && c.extNames.size === 0) return;
	const surviving = c.survivingNames();
	for (const name of c.keepNames) {
		if (surviving.has(name)) continue;
		warn(
			c.excludeNames.has(name)
				? `extension "${name}" is in both extensions: and exclude_extensions: for agent "${type}" — exclude wins`
				: `extension "${name}" requested by agent "${type}" was not loaded`,
		);
	}
	for (const name of c.extNames) {
		if (!surviving.has(name))
			warn(
				`ext:${name} referenced by agent "${type}" but extension "${name}" is not loaded (check extensions:/exclude_extensions:)`,
			);
	}
}

/**
 * Extension-registered tool names from the loaded resource loader. Extensions populate
 * `extension.tools` during `loader.reload()` and the set is stable afterwards.
 * Opt-in flip: when any `ext:` selector is present, extension tools become an explicit
 * allowlist — a loaded extension not named by a selector contributes no tools (its handlers
 * still ran), and `ext:foo/bar` narrows `foo` to `bar`.
 */
function extensionTools(
	extensions: ReadonlyArray<{ path: string; tools: ReadonlyMap<string, unknown> }>,
	extNames: Set<string>,
	narrowing: ReadonlyMap<string, Set<string>>,
): string[] {
	const names: string[] = [];
	for (const extension of extensions) {
		const canon = extensionCanonicalName(extension.path);
		if (extNames.size > 0 && !extNames.has(canon)) continue;
		const narrowed = narrowing.get(canon);
		for (const toolName of extension.tools.keys()) {
			if (!narrowed || narrowed.has(toolName)) names.push(toolName);
		}
	}
	return names;
}

/**
 * The master tool allowlist applied at session construction. pi-mono's `allowedToolNames`
 * gates BOTH registration and the initial active set, so listing the exact final set here
 * scopes the session from the first instant — no post-construction narrowing required.
 */
function sessionToolAllowlist(t: {
	toolNames: string[];
	extensionToolNames: string[];
	disallowed: readonly string[] | undefined;
	callerAllowed: readonly string[] | undefined;
	noExtensions: boolean;
}): string[] {
	const builtin = new Set(t.toolNames);
	const disallowed = t.disallowed ? new Set(t.disallowed) : undefined;
	const callerAllowed = t.callerAllowed ? new Set(t.callerAllowed) : undefined;
	return [...t.toolNames, ...t.extensionToolNames].filter((name) => {
		if (EXCLUDED_TOOL_NAMES.includes(name)) return false;
		if (disallowed?.has(name)) return false;
		// allowed_tools[] intersection: extension tools are also subject to the caller allowlist
		if (callerAllowed && !callerAllowed.has(name)) return false;
		return builtin.has(name) || !t.noExtensions;
	});
}

/** What the setup steps of one `runAgent` call share. */
interface AgentRun {
	ctx: ExtensionContext;
	type: SubagentType;
	agentConfig: AgentConfig | undefined;
	options: RunOptions;
}

function buildSystemPrompt(
	run: AgentRun,
	env: EnvInfo,
	parentSystemPrompt: string | undefined,
): string {
	const { ctx, type, agentConfig } = run;
	// Build prompt extras (memory, skill preloading)
	const extras: PromptExtras = {};
	if (agentConfig) {
		return buildAgentPrompt(agentConfig, ctx.cwd, env, parentSystemPrompt, extras);
	}
	// Unknown type fallback: spread the canonical general config (defensive —
	// unreachable in practice since index.ts resolves unknown types before calling runAgent).
	const fallback = DEFAULT_AGENTS.get("general");
	if (!fallback) throw new Error(`No fallback config available for unknown type "${type}"`);
	return buildAgentPrompt({ ...fallback, name: type }, ctx.cwd, env, parentSystemPrompt, extras);
}

/**
 * Turn an `extensions:` / `exclude_extensions:` pair into loader settings.
 *
 * - true  → all default-discovered extensions
 * - false → none (noExtensions)
 * - string[] → loader-level allowlist. Bare names keep the matching
 *   default-discovered extension; path entries load that extension fresh;
 *   "*" keeps all default-discovered extensions. Excluded extensions never
 *   bind handlers or register tools (their factory still runs once).
 */
function planExtensions(
	extensions: boolean | string[],
	excludeExtensions: string[] | undefined,
	cwd: string,
) {
	const noExtensions = extensions === false;
	const extensionsSpec = Array.isArray(extensions)
		? parseExtensionsSpec(extensions, cwd)
		: undefined;
	const keepNames = extensionsSpec?.names ?? new Set<string>();
	// `exclude_extensions:` is a denylist applied AFTER the include set — exclude wins.
	// Plain canonical names only (case-insensitive). Note: excluded extensions'
	// factories still run once during reload() (see comment above) — exclusion
	// suppresses handler binding and tool registration; it is not a sandbox.
	const excludeNames = new Set((excludeExtensions ?? []).map((n) => n.toLowerCase()));
	const hasExcludes = excludeNames.size > 0;
	// The override filters loaded extensions down to `keepNames` minus `excludeNames`.
	// It's only needed when we're neither loading everything without excludes
	// (`extensions: true` or a `"*"` wildcard) nor nothing (`noExtensions`).
	const loadAll = extensions === true || extensionsSpec?.wildcard === true;
	const additionalExtensionPaths = extensionsSpec?.paths.length ? extensionsSpec.paths : undefined;
	// Pre-filter discovered set, captured by the override — the exclude-typo warning
	// must compare against this, not the surviving set (absence from survivors is
	// an exclude *succeeding*).
	let discoveredNames: Set<string> | undefined;
	const extensionsOverride: ((base: LoadExtensionsResult) => LoadExtensionsResult) | undefined =
		noExtensions || (loadAll && !hasExcludes)
			? undefined
			: (base) => {
					discoveredNames = new Set(base.extensions.map((e) => extensionCanonicalName(e.path)));
					return {
						...base,
						extensions: base.extensions.filter((e) => {
							const name = extensionCanonicalName(e.path);
							if (excludeNames.has(name)) return false; // exclude wins
							return loadAll || keepNames.has(name);
						}),
					};
				};
	return {
		noExtensions,
		additionalExtensionPaths,
		extensionsOverride,
		keepNames,
		excludeNames,
		/** Set only once the override has run, i.e. after `loader.reload()`. */
		discoveredNames: () => discoveredNames,
	};
}

/** Resolve tool names, system prompt, extensions and skills; warn about bad config entries. */
async function loadResources(run: AgentRun) {
	const { ctx, type, agentConfig, options } = run;
	const config = getConfig(type);
	// Filesystem work and .pi config discovery both use the parent's cwd.
	const cwd = ctx.cwd;

	options.signal?.throwIfAborted();
	const env = await detectEnv(cwd);
	options.signal?.throwIfAborted();

	// Get parent system prompt for append-mode agents
	const parentSystemPrompt = ctx.getSystemPrompt();

	// Resolve extensions/skills: isolated overrides to false
	const extensions = options.isolated ? false : config.extensions;
	// Nulling excludes under isolated also suppresses the orphaned-exclude warning —
	// isolation is an intentional override, not a misconfiguration.
	const excludeExtensions = options.isolated ? undefined : config.excludeExtensions;
	const skills = options.isolated ? false : config.skills;

	// ponytail: skill-preload + persistent memory deferred to v2
	let toolNames = getToolNamesForType(type);

	// allowed_tools[] narrowing: caller-supplied subset is intersected (never widens)
	if (options.allowedToolNames) {
		toolNames = narrowTools(toolNames, options.allowedToolNames);
	}

	const systemPrompt = buildSystemPrompt(run, env, parentSystemPrompt);

	// When skills is string[], we've already preloaded them into the prompt.
	// Still pass noSkills: true since we don't need the skill loader to load them again.
	const noSkills = skills === false || Array.isArray(skills);

	const agentDir = agentDirPath();

	// Suppress AGENTS.md/CLAUDE.md and APPEND_SYSTEM.md — upstream's
	// buildSystemPrompt() re-appends both AFTER systemPromptOverride, which
	// would defeat prompt_mode: replace and isolated: true. Parent context, if
	// wanted, reaches the subagent via prompt_mode: append (parentSystemPrompt
	// is embedded in systemPromptOverride) or inherit_context (conversation).
	// `ext:` selectors from the `tools:` CSV narrow which extension tools surface to
	// the LLM. They do NOT control loading — `extensions:` is the sole authority for
	// which extensions load. `ext:foo` against an extension that `extensions:` excluded
	// is an orphan and warns after reload. `isolated` means no extension tools at all.
	const { extNames, narrowing } = parseExtSelectors(
		options.isolated ? [] : (agentConfig?.extSelectors ?? []),
	);
	const plan = planExtensions(extensions, excludeExtensions, cwd);
	const { noExtensions, keepNames, excludeNames } = plan;

	const loader = new DefaultResourceLoader({
		cwd,
		agentDir,
		noExtensions,
		additionalExtensionPaths: plan.additionalExtensionPaths,
		extensionsOverride: plan.extensionsOverride,
		noSkills,
		noPromptTemplates: true,
		noThemes: true,
		noContextFiles: true,
		systemPromptOverride: () => systemPrompt,
		appendSystemPromptOverride: () => [],
	});
	await loader.reload();
	options.signal?.throwIfAborted();

	warnExtensionConfig(options.onWarning, type, {
		builtinToolNames: agentConfig?.builtinToolNames,
		noExtensions,
		excludeNames,
		discoveredNames: plan.discoveredNames(),
		keepNames,
		extNames,
		survivingNames: () =>
			new Set(loader.getExtensions().extensions.map((e) => extensionCanonicalName(e.path))),
	});

	return { cwd, agentDir, loader, toolNames, noExtensions, extNames, narrowing };
}

/**
 * Resolve model: explicit option > config.model > parent model.
 * Uses the shared resolveModel() (fuzzy + exact) so config.model strings
 * like "haiku" resolve the same way as tool-path model params.
 */
function resolveSessionModel({ ctx, type, agentConfig, options }: AgentRun) {
	let model = options.model;
	if (!model && agentConfig?.model) {
		const resolved = resolveModel(agentConfig.model, ctx.modelRegistry);
		if (typeof resolved === "string") {
			// Unresolvable config model — fall back to parent silently, warn caller.
			options.onWarning?.(
				`agent "${type}" config.model "${agentConfig.model}" could not be resolved — using parent model`,
			);
			model = ctx.model;
		} else {
			model = resolved;
		}
	}
	return model || ctx.model;
}

/** Create the child session with its final tool allowlist and bind its extensions. */
async function buildSession(run: AgentRun): Promise<AgentSession> {
	const { type, agentConfig, options } = run;

	const resources = await loadResources(run);
	const { cwd, agentDir, loader, toolNames, noExtensions, extNames, narrowing } = resources;
	const model = resolveSessionModel(run);

	// Resolve thinking level: explicit option > agent config > subagent default.
	// Keep this fallback here as well as invocation-config so programmatic callers
	// that bypass the public agent tool receive the same default.
	const thinkingLevel = options.thinkingLevel ?? agentConfig?.thinking ?? "medium";

	const allowedTools = sessionToolAllowlist({
		toolNames,
		extensionToolNames: noExtensions
			? []
			: extensionTools(loader.getExtensions().extensions, extNames, narrowing),
		disallowed: agentConfig?.disallowedTools,
		callerAllowed: options.allowedToolNames,
		noExtensions,
	});

	const sessionOpts: NonNullable<Parameters<typeof createAgentSession>[0]> = {
		cwd,
		agentDir,
		sessionManager: SessionManager.inMemory(cwd),
		settingsManager: SettingsManager.create(cwd, agentDir),
		model,
		tools: allowedTools,
		resourceLoader: loader,
	};
	if (thinkingLevel) {
		sessionOpts.thinkingLevel = thinkingLevel;
	}

	options.signal?.throwIfAborted();
	const { session } = await createAgentSession(sessionOpts);

	const baseSessionName = agentConfig?.name ?? type;
	session.setSessionName(
		options.agentId ? `${baseSessionName}#${options.agentId.slice(0, 8)}` : baseSessionName,
	);
	reportUsageToParent(session, options.pi, baseSessionName);

	// Bind extensions so that session_start fires and extensions can initialize
	// (e.g. loading credentials, setting up state). Tool gating already happened
	// at session construction via the `tools:` allowlist above — no separate
	// post-bind filter is needed. All ExtensionBindings fields are optional.
	const cleanupStartupAbort = forwardAbortSignal(session, options.signal);
	try {
		options.signal?.throwIfAborted();
		await session.bindExtensions({
			onError: (err) => {
				options.onWarning?.(`extension error: ${err.extensionPath}`);
			},
		});
		options.signal?.throwIfAborted();
	} catch (error) {
		// Nobody else holds this session yet, so release it and its listeners here.
		session.dispose();
		throw error;
	} finally {
		cleanupStartupAbort();
	}
	return session;
}

/** Prompt the new session under the turn limit and collect its final text. */
async function promptWithTurnLimit(
	session: AgentSession,
	prompt: string,
	run: AgentRun,
): Promise<ResumeResult> {
	const { ctx, agentConfig, options } = run;
	// Build the effective prompt first: it can throw, and nothing is attached yet.
	const parentContext = options.inheritContext ? buildParentContext(ctx) : "";
	const effectivePrompt = parentContext ? parentContext + prompt : prompt;

	// Track turns for graceful max_turns enforcement via the shared helper.
	const maxTurns = normalizeMaxTurns(options.maxTurns ?? agentConfig?.maxTurns);
	const turnLimit = attachTurnLimit(session, {
		maxTurns,
		onTurnEnd: options.onTurnEnd,
		onTextDelta: options.onTextDelta,
		onToolActivity: options.onToolActivity,
		onAssistantUsage: options.onAssistantUsage,
		onCompaction: options.onCompaction,
	});

	const collector = collectResponseText(session);
	const cleanupAbort = forwardAbortSignal(session, options.signal);

	try {
		options.signal?.throwIfAborted();
		await session.prompt(effectivePrompt);
	} finally {
		turnLimit.unsubscribe();
		collector.unsubscribe();
		cleanupAbort();
	}

	const responseText = collector.getText().trim() || getLastAssistantText(session);
	return {
		responseText,
		aborted: turnLimit.wasAborted(),
		steered: turnLimit.wasSteered(),
	};
}

export async function runAgent(
	ctx: ExtensionContext,
	type: SubagentType,
	prompt: string,
	options: RunOptions,
): Promise<RunResult> {
	const run: AgentRun = { ctx, type, agentConfig: getAgentConfig(type), options };
	const session = await buildSession(run);
	options.onSessionCreated?.(session);
	return { ...(await promptWithTurnLimit(session, prompt, run)), session };
}

/** Result shape for `resumeAgent` — mirrors the essential fields of `RunResult`. */
export interface ResumeResult {
	responseText: string;
	/** True if the agent was hard-aborted (max_turns + grace exceeded). */
	aborted: boolean;
	/** True if the agent was steered to wrap up (hit soft turn limit) but finished in time. */
	steered: boolean;
}

/**
 * Send a new prompt to an existing session (resume).
 *
 * Turn counting starts fresh at 0 for each resume — the original run's count
 * is a display stat on the record; re-applying the cap per-resume is the sane
 * semantic (the resumed prompt is a fresh task).
 */
export async function resumeAgent(
	session: AgentSession,
	prompt: string,
	options: {
		maxTurns?: number;
		onTurnEnd?: (turnCount: number) => void;
		onTextDelta?: (delta: string, fullText: string) => void;
		onToolActivity?: (activity: ToolActivity) => void;
		onAssistantUsage?: (
			usage: { input: number; output: number; cacheWrite: number },
			generationMs: number,
		) => void;
		onCompaction?: (info: {
			reason: "manual" | "threshold" | "overflow";
			tokensBefore: number;
		}) => void;
		signal?: AbortSignal;
	} = {},
): Promise<ResumeResult> {
	const collector = collectResponseText(session);
	const cleanupAbort = forwardAbortSignal(session, options.signal);

	// Reuse the shared turn-limit helper — same soft steer + grace abort as runAgent.
	const turnLimit = attachTurnLimit(session, {
		maxTurns: normalizeMaxTurns(options.maxTurns),
		onTurnEnd: options.onTurnEnd,
		onTextDelta: options.onTextDelta,
		onToolActivity: options.onToolActivity,
		onAssistantUsage: options.onAssistantUsage,
		onCompaction: options.onCompaction,
	});

	try {
		options.signal?.throwIfAborted();
		await session.prompt(prompt);
	} finally {
		turnLimit.unsubscribe();
		collector.unsubscribe();
		cleanupAbort();
	}

	const responseText = collector.getText().trim() || getLastAssistantText(session);
	return {
		responseText,
		aborted: turnLimit.wasAborted(),
		steered: turnLimit.wasSteered(),
	};
}

/**
 * Get the subagent's conversation messages as formatted text.
 *
 * A character cap (`maxChars`, default 30 000) prevents verbose output from
 * flooding the parent's context window. The cap is tail-anchored: the MOST
 * RECENT parts are kept, oldest are dropped, and a marker line indicates how
 * many entries were omitted (same pattern as `buildParentContext`).
 */
/** Render messages into labelled transcript parts ("[User]: …", "[Assistant]: …", …). */
function formatMessageParts(messages: AgentSession["messages"]): string[] {
	const parts: string[] = [];

	for (const msg of messages) {
		if (msg.role === "user") {
			const text = typeof msg.content === "string" ? msg.content : extractText(msg.content);
			if (text.trim()) parts.push(`[User]: ${text.trim()}`);
		} else if (msg.role === "assistant") {
			const textParts: string[] = [];
			const toolCalls: string[] = [];
			for (const c of msg.content) {
				if (c.type === "text" && c.text) textParts.push(c.text);
				else if (c.type === "toolCall")
					toolCalls.push(`  Tool: ${(c as ToolCall).name ?? "unknown"}`);
			}
			if (textParts.length > 0) parts.push(`[Assistant]: ${textParts.join("\n")}`);
			if (toolCalls.length > 0) parts.push(`[Tool Calls]:\n${toolCalls.join("\n")}`);
		} else if (msg.role === "toolResult") {
			const text = extractText(msg.content);
			const truncated = text.length > 200 ? `${text.slice(0, 200)}...` : text;
			parts.push(`[Tool Result (${msg.toolName})]: ${truncated}`);
		}
	}

	return parts;
}

/** Tail-anchored char budget: keep the most recent parts, drop the oldest. */
function applyTailBudget(parts: string[], maxChars: number): string {
	if (parts.length === 0) return "";

	let budget = maxChars;
	let firstKept = parts.length;
	for (let i = parts.length - 1; i >= 0; i--) {
		const part = parts[i];
		if (!part) break;
		const cost = part.length + (i < parts.length - 1 ? 2 : 0);
		if (budget - cost < 0) break;
		budget -= cost;
		firstKept = i;
	}

	const omitted = firstKept;
	const kept = parts.slice(firstKept);
	const marker =
		omitted > 0
			? `[\u2026truncated: ${omitted} earlier ${omitted === 1 ? "entry" : "entries"} omitted]\n\n`
			: "";

	return marker + kept.join("\n\n");
}

export function getAgentConversation(session: AgentSession, maxChars = 30_000): string {
	return applyTailBudget(formatMessageParts(session.messages), maxChars);
}

/**
 * Transcript of the last N turns of a session — one "turn" = an assistant
 * message plus its tool calls/results (mirrors the `turn_end` counting in
 * attachTurnLimit). A leading user-only group (the initial prompt) does not
 * count as a turn. Works on terminated sessions too: session.messages is
 * retained on the record until cleanup, so stopped/aborted/errored agents
 * still have their partial history.
 */
export function getAgentLastTurns(session: AgentSession, turns: number, maxChars = 30_000): string {
	const groups: AgentSession["messages"][] = [];
	let current: AgentSession["messages"] = [];
	for (const msg of session.messages) {
		if (msg.role === "assistant" && current.length > 0) {
			groups.push(current);
			current = [];
		}
		current.push(msg);
	}
	if (current.length > 0) groups.push(current);

	const turnGroups = groups.filter((g) => g.some((m) => m.role === "assistant"));
	const kept = turnGroups.slice(-Math.max(1, Math.floor(turns)));
	return applyTailBudget(formatMessageParts(kept.flat()), maxChars);
}
