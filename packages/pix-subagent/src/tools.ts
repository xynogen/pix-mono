/**
 * tools.ts — the `agent` tool: spawn a sub-agent (fg or bg).
 * `agent_control` lives in ./control.ts.
 *
 * Design notes:
 * - volatile model/type catalogs live behind agent_control, not the agent schema.
 * - allowed_tools[] intersects the resolved tool set (never widens).
 * - modelName is ALWAYS populated (the pix twist — shown even when same as parent).
 * - renderCall/renderResult ported from tintinweb/pi-subagents (MIT).
 *
 * Token-cost note: the `agent` tool is the most expensive call the LLM makes
 * (a detailed `prompt` field alone is 50-200 output tokens). Parameter keys are
 * kept short (`type`, `turns`, `background`) and rare options (`isolated`,
 * `inherit_context`) are intentionally absent from the schema — they bloat
 * every call with `false` fillers yet are almost never used. They remain
 * configurable via custom agent .md frontmatter (../custom-agents.ts) for the
 * rare case that needs them.
 */

import { lookupBenchmark } from "@xynogen/pix-data";
import { commandPreview } from "@xynogen/pix-pretty/command-preview";
import { bodyText, frameToolResult, glyphBody, titleBlock } from "@xynogen/pix-pretty/frame";
import { showOverlay } from "@xynogen/pix-pretty/gate-overlay";
import { renderTitle } from "@xynogen/pix-pretty/render-row";
import { getTextContent, makeErrorResult } from "@xynogen/pix-pretty/result";
import { Text, truncateToWidth } from "@xynogen/pix-pretty/tui";
import { describeActivity, formatContext } from "@xynogen/pix-pretty/widget-format";
import { type CollapseState, tickCollapse } from "@xynogen/pix-runtime/collapse";
import { getErrorMessage } from "@xynogen/pix-runtime/errors";
import { defineTool, type ToolDefinition } from "@xynogen/pix-runtime/host";
import { icon } from "@xynogen/pix-runtime/icon-catalog";
import { isRpcClient } from "@xynogen/pix-runtime/platform";
import { Type } from "typebox";
import { type AgentManager, DEFAULT_MAX_RETAINED } from "./agent-manager.ts";
import { normalizeMaxTurns, SUBAGENT_TOOL_NAMES } from "./agent-runner.ts";
import { BUILTIN_TOOL_NAMES, getAgentConfig, getAvailableTypes, getConfig } from "./agent-types.ts";
import { textResult } from "./control.ts";
import { resolveAgentInvocationConfig } from "./invocation-config.ts";
import { resolveModel } from "./model-resolver.ts";
import {
	agentFinishedParts,
	formatAgentCall,
	formatAgentFinishedLine,
	formatAgentRunningLine,
} from "./tool-render.ts";
import type { AgentActivity, AgentDetails, AgentInvocation } from "./types.ts";
import { getSessionContextUsage, type SessionLike } from "./usage.ts";

export {
	fmtTokenCount,
	formatContext,
	formatMs,
	formatTokens,
	formatToolUses,
	formatTurns,
} from "@xynogen/pix-pretty/widget-format";
export {
	formatAgentCall,
	formatAgentCompletedLine,
	formatAgentFinishedLine,
} from "./tool-render.ts";
export type { AgentActivity, AgentDetails } from "./types.ts";

/** Strip provider prefix + date suffix for a compact model label. e.g. "anthropic/claude-haiku-4-5-20251001" → "haiku-4-5" */
export function shortModelLabel(model: { provider: string; id: string; name?: string }): string {
	// prefer name, strip "Claude " prefix
	if (model.name) return model.name.replace(/^Claude\s+/i, "").toLowerCase();
	const id = model.id.replace(/-\d{8}$/, ""); // strip date suffix
	return id;
}

// ── compact tool description ────────────────────────────────────────────────

export function buildAgentToolDescription(): string {
	return "Launch a sub-agent only for delegated work; use direct tools for known tasks. Call agent_control(action:'info') to discover types, models, or active IDs. Keep prompts self-contained and never fork/inherit parent context. Use thinking medium or high; anything above high requires prior user approval after a concrete benefit and cost/latency justification. Omit model to inherit the parent model.";
}

// ── agent tool ───────────────────────────────────────────────────────────────

export function createAgentTool(
	pi: Parameters<typeof manager.spawn>[0],
	manager: AgentManager,
	agentActivity: Map<string, AgentActivity>,
	reloadCustomAgents: () => void,
) {
	const deps: AgentToolDeps = { pi, manager, agentActivity, reloadCustomAgents };
	return defineTool({
		name: SUBAGENT_TOOL_NAMES.AGENT,
		label: "Agent",
		renderShell: "self",
		description: buildAgentToolDescription(),
		promptSnippet: "Launch autonomous sub-agents for complex multi-step tasks",

		parameters: Type.Object({
			prompt: Type.String({
				description:
					"Self-contained brief: objective, output format, tools/sources to use, and scope limits (files, what not to touch). Never rely on forked parent context. Delegation suits reading and research; avoid parallel agents editing the same files.",
			}),
			description: Type.String({ description: "Short 3-5 word UI label." }),
			type: Type.String({
				description: "Agent type; see agent_control(action:'info', kind:'types').",
			}),
			model: Type.Optional(
				Type.String({ description: "Optional model override; omit to inherit." }),
			),
			allowed_tools: Type.Optional(
				Type.Array(Type.String(), { description: "General-purpose tool restriction." }),
			),
			thinking: Type.Optional(
				Type.Enum(["off", "minimal", "low", "medium", "high", "xhigh", "max"] as const, {
					type: "string",
					description:
						'Reasoning effort. Use only "medium" (default) or "high" unless the user explicitly approves a higher level after a concrete benefit and cost/latency justification.',
				}),
			),
			grant: Type.Optional(
				Type.Array(Type.String(), {
					description:
						"Gated shell commands this agent will need, such as `rm -rf /tmp/x` or `git push *` (` *` matches any arguments). The user approves the list once at spawn. Omit when not needed.",
				}),
			),
			turns: Type.Optional(
				Type.Number({ description: "Maximum turns; omit for unlimited.", minimum: 1 }),
			),
			resume: Type.Optional(Type.String({ description: "Agent ID to continue." })),
			background: Type.Optional(
				Type.Boolean({ description: "Run asynchronously. Default true.", default: true }),
			),
			remind: Type.Optional(
				Type.Boolean({
					description:
						"Wake idle main agent on background completion. Default false; respects Esc.",
					default: false,
				}),
			),
		}),

		renderCall: renderAgentCall,

		renderResult: (...args) => renderAgentResult(deps, ...args),

		execute: (_toolCallId, params, signal, onUpdate, ctx) =>
			executeAgent(deps, params, signal, onUpdate, ctx),
	});
}

type DetailBase = Pick<
	AgentDetails,
	"displayName" | "description" | "subagentType" | "modelName" | "tags"
> & { tags: string[] };
type SpawnOptions = Parameters<AgentManager["spawn"]>[4];
type AgentUpdate = (result: ReturnType<typeof textResult>) => void;

/** Everything one `agent` call needs to start a child, shared by the fg and bg paths. */
interface AgentLaunch {
	pi: Parameters<AgentManager["spawn"]>[0];
	ctx: Parameters<AgentManager["spawn"]>[1];
	manager: AgentManager;
	agentActivity: Map<string, AgentActivity>;
	subagentType: string;
	prompt: string;
	detailBase: DetailBase;
	/** Spawn options without the mode-specific fields (isBackground, signal, callbacks). */
	spawn: Omit<SpawnOptions, "isBackground" | "signal">;
}

/** What the `agent` tool closes over. */
interface AgentToolDeps {
	pi: Parameters<AgentManager["spawn"]>[0];
	manager: AgentManager;
	agentActivity: Map<string, AgentActivity>;
	reloadCustomAgents: () => void;
}
type AgentParams = Record<string, unknown>;

/** Resolve agent type, model and run settings from the call, or the error to return. */
function resolveInvocation(params: AgentParams, ctx: AgentLaunch["ctx"]) {
	const rawType = (params.type as string | undefined) ?? "general";
	const resolvedKey =
		getAvailableTypes().find((t) => t.toLowerCase() === rawType.toLowerCase()) ?? rawType;
	const subagentType = getAvailableTypes().includes(resolvedKey) ? resolvedKey : "general";
	const fellBack = subagentType === "general" && resolvedKey !== "general";

	const displayName = getConfig(subagentType).displayName;
	const customConfig = getAgentConfig(subagentType);

	const resolvedConfig = resolveAgentInvocationConfig(customConfig, {
		model: params.model as string | undefined,
		thinking: params.thinking as string | undefined,
		turns: params.turns as number | undefined,
	});

	// Resolve model — ALWAYS compute modelName (the pix twist)
	let model = ctx.model;
	if (resolvedConfig.modelInput) {
		const resolved = resolveModel(resolvedConfig.modelInput, ctx.modelRegistry);
		if (typeof resolved === "string") {
			// Model not found — return error to planner so it can re-pick
			if (resolvedConfig.modelFromParams) return { error: makeErrorResult(resolved, undefined) };
			// Config-specified but unavailable: silent fallback to parent
		} else {
			model = resolved;
		}
	}
	// Always set modelName (the twist: visible even when same as parent)
	const modelName = model ? shortModelLabel(model) : undefined;

	if (subagentType === "Mentor" && model && ctx.model) {
		const rejected = mentorGuard(model.id, ctx.model.id, modelName);
		if (rejected) return { error: makeErrorResult(rejected, undefined) };
	}

	const { thinking, inheritContext, isolated } = resolvedConfig;
	const effectiveMaxTurns = normalizeMaxTurns(resolvedConfig.maxTurns);
	const isBackground = runsInBackground(params.background);

	// Build invocation snapshot (for widget + notification)
	const agentInvocation: AgentInvocation = {
		modelName, // always set
		thinking,
		maxTurns: effectiveMaxTurns,
		isolated,
		inheritContext,
		remind: isBackground && params.remind === true && !isRpcClient(ctx),
	};

	const detailBase: DetailBase = {
		displayName,
		description: params.description as string,
		subagentType,
		modelName, // pix twist: always pass through
		// Surface any config-load warnings (e.g. invalid thinking level)
		tags: [...(customConfig?.warnings ?? [])],
	};
	if (fellBack) detailBase.tags.push("(unknown type → general)");
	if (thinking) detailBase.tags.push(`thinking: ${thinking}`);
	if (isolated) detailBase.tags.push("isolated");
	if (agentInvocation.remind) detailBase.tags.push("remind:on");

	return {
		detailBase,
		subagentType,
		isBackground,
		spawn: {
			description: params.description as string,
			model,
			maxTurns: effectiveMaxTurns,
			isolated,
			inheritContext,
			thinkingLevel: thinking,
			invocation: agentInvocation,
		},
	};
}

/** Ask once for the listed commands. No UI, a denial or an empty list means no grant. */
async function approveGrant(
	commands: string[] | undefined,
	agent: string,
	signal: AbortSignal | undefined,
	ctx: AgentLaunch["ctx"],
): Promise<string[] | undefined> {
	if (!commands?.length || !ctx.hasUI) return undefined;
	// JSON quoting keeps control characters and line breaks visible.
	const list = commands.map((command) => JSON.stringify(command).slice(1, -1));
	const result = await showOverlay(ctx.ui, {
		mode: "confirm",
		icon: icon("warn"),
		title: `Dangerous — commands for subagent ${agent}`,
		body: ["These run without a prompt while the agent works.", ...list],
		command: list.join("\n"),
		accent: "warning",
		signal,
		choices: [
			{ value: "yes", label: "Allow — for this agent", description: "Run these without asking" },
			{ value: "no", label: "Deny — ask each time", description: "Keep the gate prompts" },
		],
	});
	return result.action === "approved" ? commands : undefined;
}

async function executeAgent(
	deps: AgentToolDeps,
	params: AgentParams,
	signal: AbortSignal | undefined,
	onUpdate: AgentUpdate | undefined,
	ctx: AgentLaunch["ctx"],
) {
	if (params.remind !== undefined && typeof params.remind !== "boolean") {
		return { ...textResult("remind must be a boolean."), isError: true };
	}
	deps.reloadCustomAgents();

	const invocation = resolveInvocation(params, ctx);
	if (invocation.error) return invocation.error;
	const { detailBase, subagentType, isBackground } = invocation;
	const { pi, manager, agentActivity } = deps;

	if (params.resume) {
		return resumeAgent(
			manager,
			params.resume as string,
			params.prompt as string,
			signal,
			detailBase,
		);
	}

	// [] is a real restriction (no tools); only omission means unrestricted.
	const allowedTools = params.allowed_tools as string[] | undefined;
	const unknownTools = unknownToolNames(pi, allowedTools);
	if (unknownTools.length > 0) {
		if (unknownTools.length === allowedTools?.length) {
			return makeErrorResult(
				`No agent launched: every name in allowed_tools is unknown (${unknownTools.join(", ")}).`,
				undefined,
			);
		}
		detailBase.tags.push(`(unknown tool names ignored: ${unknownTools.join(", ")})`);
	}

	const gateCommands = await approveGrant(
		params.grant as string[] | undefined,
		detailBase.displayName,
		signal,
		ctx,
	);
	if (params.grant && !gateCommands) detailBase.tags.push("(grant denied)");

	const launch: AgentLaunch = {
		pi,
		ctx,
		manager,
		agentActivity,
		subagentType,
		prompt: params.prompt as string,
		detailBase,
		spawn: { ...invocation.spawn, allowedToolNames: allowedTools, gateCommands },
	};
	if (isBackground) return launchBackground(launch, invocation.spawn.invocation.remind === true);
	return runForeground(launch, signal, onUpdate);
}

type AgentRender = Required<Pick<ToolDefinition, "renderCall" | "renderResult">>;

function renderAgentCall(...[args, theme, renderCtx]: Parameters<AgentRender["renderCall"]>) {
	if ((renderCtx.state as CollapseState).collapsed && !renderCtx.expanded)
		return new Text("", 0, 0);
	const input = args as Record<string, unknown>;
	const header = formatAgentCall(input, theme, false, renderTitle(theme, "agent", renderCtx));
	if (typeof input.prompt !== "string" || !input.prompt) return new Text(header, 0, 0);
	const preview = commandPreview(header, input.prompt, undefined, theme, renderCtx);
	// A blank row, so the status row below does not run into the prompt.
	return { ...preview, render: (width: number) => [...preview.render(width), ""] };
}

/** A background launch: stays "Launched" until the manager record settles. */
function launchedCard(
	details: AgentDetails,
	agentId: string,
	theme: Parameters<AgentRender["renderResult"]>[2],
	{ manager, agentActivity }: AgentToolDeps,
) {
	let terminalLine: string | undefined;
	const launchedLine = theme.fg(
		"dim",
		`  ⎿  Launched${details.modelName ? ` ${theme.fg("muted", `[${details.modelName}]`)}` : ""} — result auto-delivered on completion`,
	);
	return {
		render: (width: number) => {
			if (terminalLine) return [truncateToWidth(terminalLine, width)];
			const record = manager.getRecord(agentId);
			if (!record || record.status === "running" || record.status === "queued")
				return [truncateToWidth(launchedLine, width)];
			const activity = agentActivity.get(record.id);
			const liveDetails = buildDetails(
				{
					displayName: details.displayName,
					description: details.description,
					subagentType: details.subagentType,
					modelName: details.modelName,
					tags: details.tags,
				},
				record,
				activity,
			);
			terminalLine = formatAgentFinishedLine(liveDetails, theme);
			return [truncateToWidth(terminalLine, width)];
		},
		invalidate() {},
	};
}

function renderAgentResult(
	deps: AgentToolDeps,
	...[result, { expanded, isPartial }, theme, renderCtx]: Parameters<AgentRender["renderResult"]>
) {
	const details = result.details as AgentDetails | undefined;
	if (!details) {
		const text = result.content[0]?.type === "text" ? result.content[0].text : "";
		const component = new Text(bodyText(text, theme), 0, 0);
		return isPartial ? component : frameToolResult(component, theme, renderCtx.isError);
	}

	// Streaming / running — show a compact live status line so the model
	// and activity are visible inline in the transcript (the ● Agents
	// widget carries full detail above the editor).
	if (isPartial || details.status === "running" || details.status === "queued") {
		return titleBlock(formatAgentRunningLine(details, theme));
	}

	// Background launches return before the child completes. While it runs, the
	// ● Agents widget is the one live surface, so this card stays “Launched”.
	// It follows the manager record only to show the finished line.
	if (details.status === "background" && details.agentId) {
		return launchedCard(details, details.agentId, theme, deps);
	}

	// Collapse only terminal results. Expansion keeps all model-visible output.
	const collapsed = tickCollapse(
		SUBAGENT_TOOL_NAMES.AGENT,
		renderCtx.state as CollapseState,
		renderCtx.invalidate,
		expanded,
	);
	if (collapsed) return titleBlock(formatAgentFinishedLine(details, theme));
	// The status row wraps under its marker; the result text sits in the body column, dim.
	const { marker, text } = agentFinishedParts(details, theme);
	const resultText = getTextContent(result);
	const component = glyphBody(
		marker,
		resultText ? `${text}\n${theme.fg("dim", resultText)}` : text,
	);
	if (details.status === "completed" || details.status === "steered")
		return frameToolResult(component, theme, false);
	if (
		details.status === "error" ||
		((details.status === "aborted" || details.status === "stopped") && renderCtx.isError === true)
	)
		return frameToolResult(component, theme, true);
	return component;
}

/**
 * Mentor guard: reject when the chosen model is weaker than the parent
 * OR when benchmark data is missing (can't verify it meets the floor).
 * Equal or higher scores are allowed — same-tier calls (e.g. Opus → Opus)
 * are useful for a second perspective on critical decisions.
 * Returns the rejection message, or undefined when the model passes.
 */
function mentorGuard(
	childId: string,
	parentId: string,
	modelName: string | undefined,
): string | undefined {
	const childScore = lookupBenchmark(childId)?.overallScore ?? null;
	const parentScore = lookupBenchmark(parentId)?.overallScore ?? null;
	if (childScore == null || parentScore == null) {
		const missing = [
			childScore == null ? `"${modelName}"` : "",
			parentScore == null ? "current model" : "",
		]
			.filter(Boolean)
			.join(" and ");
		return (
			`Cannot verify Mentor model is at least as capable as the parent — no benchmark score for ${missing}. ` +
			`Pick a model with a known ⚡ score from the available models list so the guard can verify it.`
		);
	}
	if (childScore < parentScore) {
		return (
			`Mentor model "${modelName}" (⚡${childScore}) is weaker than the current model (⚡${parentScore}). ` +
			`Mentor requires a model at least as capable as the parent (⚡${parentScore}+) — pick one from the available models list.`
		);
	}
	return undefined;
}

async function resumeAgent(
	manager: AgentManager,
	id: string,
	prompt: string,
	signal: AbortSignal | undefined,
	detailBase: DetailBase,
) {
	const existing = manager.getRecord(id);
	if (!existing)
		return makeErrorResult(
			`Agent not found: "${id}". Only the last ${DEFAULT_MAX_RETAINED} finished agents are kept per session; older ones are evicted.`,
			undefined,
		);
	if (!existing.session)
		return makeErrorResult(`Agent "${id}" has no active session to resume.`, undefined);
	const record = await manager.resume(id, prompt, signal);
	if (!record) return makeErrorResult(`Failed to resume agent "${id}".`, undefined);
	if (record === "busy")
		return textResult(
			`Agent "${id}" is still running (or still stopping). Use steer to redirect it, or wait for it to finish, then resume.`,
		);
	return runResult(record, buildDetails(detailBase, record));
}

/** Inline result of a finished run; a run that ended in "error" is a failed call. */
function runResult(record: { result?: string; error?: string } | undefined, details: AgentDetails) {
	const text = record?.result?.trim() || record?.error?.trim() || "No output.";
	return details.status === "error" ? makeErrorResult(text, details) : textResult(text, details);
}

/** `allowed_tools` names that are neither built-in nor registered by an extension. */
function unknownToolNames(pi: AgentLaunch["pi"], allowed: string[] | undefined): string[] {
	if (!allowed?.length) return [];
	const known = new Set([...BUILTIN_TOOL_NAMES, ...pi.getAllTools().map((tool) => tool.name)]);
	return allowed.filter((name) => !known.has(name));
}

/** Background mode: spawn and return immediately. */
function launchBackground(launch: AgentLaunch, remind: boolean) {
	const { pi, ctx, manager, agentActivity, subagentType, prompt, detailBase } = launch;
	const { state, callbacks } = createActivityTracker(launch.spawn.maxTurns, () => {
		agentActivity.set(id, state);
	});

	let id: string;
	try {
		id = manager.spawn(pi, ctx, subagentType, prompt, {
			...launch.spawn,
			isBackground: true,
			// Intentionally no `signal` here: the tool-call signal is aborted
			// when the parent turn ends, which would kill the background agent
			// prematurely — bg agents are meant to outlive the spawning turn.
			...callbacks,
		});
	} catch (err) {
		return makeErrorResult(getErrorMessage(err), undefined);
	}

	agentActivity.set(id, state);

	return textResult(
		`Launched ${id}. To steer or stop it while it runs: agent_control action:"steer"/"stop". ` +
			`Its result is delivered automatically when it finishes — do NOT poll, sleep-wait, or call agent_control just to fetch it. ` +
			`Idle continuation: remind:${remind ? "on" : "off"}. Stop is gentle by default: the agent summarizes its progress first, so partial work is never lost. Continue with other work or respond to the user.`,
		{
			...detailBase,
			toolUses: 0,
			context: "",
			durationMs: 0,
			status: "background",
			agentId: id,
		},
	);
}

/** Live `running` details for one foreground progress tick. */
function foregroundProgress(
	detailBase: DetailBase,
	act: AgentActivity | undefined,
	startedAt: number,
	spinnerFrame: number,
): AgentDetails {
	const contextUsage = act?.session ? getSessionContextUsage(act.session as SessionLike) : null;
	return {
		...detailBase,
		toolUses: act?.toolUses ?? 0,
		context: formatContext(contextUsage),
		outputTokens: act?.lifetimeUsage.output,
		streamingMs: act?.streamingMs,
		durationMs: Date.now() - startedAt,
		status: "running" as const,
		activity: act ? describeActivity(act.activeTools, act.responseText) : "thinking…",
		spinnerFrame,
		turnCount: act?.turnCount,
		maxTurns: act?.maxTurns,
	};
}

/** Foreground mode (background: false): await inline with streaming progress. */
async function runForeground(
	launch: AgentLaunch,
	signal: AbortSignal | undefined,
	onUpdate: AgentUpdate | undefined,
) {
	const { pi, ctx, manager, agentActivity, subagentType, prompt, detailBase } = launch;
	const maxTurns = launch.spawn.maxTurns;
	let spinnerFrame = 0;
	const startedAt = Date.now();
	const progress = onUpdate
		? setInterval(() => {
				spinnerFrame++;
				const details = foregroundProgress(
					detailBase,
					agentActivity.get(id),
					startedAt,
					spinnerFrame,
				);
				onUpdate(textResult("", details));
			}, 80)
		: undefined;

	const { state, callbacks } = createActivityTracker(maxTurns, () => {
		agentActivity.set(id, state);
	});

	let id: string;
	try {
		id = manager.spawn(pi, ctx, subagentType, prompt, {
			...launch.spawn,
			// Keep the manager record foreground so the widget does not render
			// a second status line while this blocking tool call streams inline.
			isBackground: false,
			signal, // foreground: parent abort kills the agent
			...callbacks,
		});
	} catch (err) {
		if (progress) clearInterval(progress);
		return makeErrorResult(getErrorMessage(err), undefined);
	}

	agentActivity.set(id, state);

	// Emit initial partial so renderResult shows the live line immediately
	onUpdate?.(
		textResult("", {
			...detailBase,
			toolUses: 0,
			context: "",
			durationMs: 0,
			status: "running" as const,
			activity: "starting…",
			spinnerFrame: 0,
			turnCount: 0,
			maxTurns,
		}),
	);

	// Await the agent's promise — this blocks the tool call until the agent finishes
	const record = manager.getRecord(id);
	if (record?.promise) await record.promise;

	if (progress) clearInterval(progress);

	// Suppress the completion notification — result is returned inline
	const finalRecord = manager.getRecord(id);
	if (finalRecord) finalRecord.resultConsumed = true;

	agentActivity.delete(id);

	return runResult(
		finalRecord,
		buildDetails(
			detailBase,
			finalRecord ?? {
				toolUses: 0,
				startedAt: Date.now(),
				status: "error",
				lifetimeUsage: { input: 0, output: 0, cacheWrite: 0 },
			},
			state,
		),
	);
}

/**
 * Background is the safe default: parent work can continue while an independent
 * child runs. Only an explicit `false` opts into the blocking inline-result path.
 */
export function runsInBackground(background: unknown): boolean {
	return background !== false;
}

// ── shared helpers ───────────────────────────────────────────────────────────

/**
 * Create an AgentActivity state and spawn callbacks for tracking tool usage.
 *
 * `onWarning` pushes messages into `state.warnings` and triggers a stream update.
 * The fg path surfaces warnings via `detailBase.tags` when building final details;
 * bg agents store warnings on the state but don't surface them via notifications —
 * the notification path doesn't carry tags, and retrofitting it is non-trivial.
 * Fg-only surfacing is acceptable: bg warnings are rare config errors that also
 * appear in the parent's agent config diagnostics.
 */
export function createActivityTracker(maxTurns?: number, onStreamUpdate?: () => void) {
	const state: AgentActivity & { durationMs: number; warnings: string[] } = {
		activeTools: new Map(),
		toolUses: 0,
		turnCount: 0,
		maxTurns,
		responseText: "",
		session: undefined,
		lifetimeUsage: { input: 0, output: 0, cacheWrite: 0 },
		streamingMs: 0,
		durationMs: 0,
		warnings: [],
	};
	const startedAt = Date.now();

	const callbacks = {
		onWarning: (message: string) => {
			state.warnings.push(message);
			onStreamUpdate?.();
		},
		onToolActivity: (activity: { type: "start" | "end"; toolName: string }) => {
			if (activity.type === "start") {
				state.activeTools.set(`${activity.toolName}_${Date.now()}`, activity.toolName);
			} else {
				for (const [key, name] of state.activeTools) {
					if (name === activity.toolName) {
						state.activeTools.delete(key);
						break;
					}
				}
				state.toolUses++;
			}
			onStreamUpdate?.();
		},
		onTextDelta: (_delta: string, fullText: string) => {
			state.responseText = fullText;
			state.durationMs = Date.now() - startedAt;
			onStreamUpdate?.();
		},
		onTurnEnd: (turnCount: number) => {
			state.turnCount = turnCount;
			onStreamUpdate?.();
		},
		onSessionCreated: (session: unknown) => {
			state.session = session as AgentActivity["session"];
		},
		onAssistantUsage: (
			usage: { input: number; output: number; cacheWrite: number },
			generationMs: number,
		) => {
			// generationMs is the full message_start→message_end window, so t/s
			// (output / streamingMs) includes the reasoning phase. A text-delta-only
			// window made t/s wildly high for thinking models (usage.output counts
			// reasoning tokens).
			state.streamingMs += generationMs;
			state.lifetimeUsage.input += usage.input;
			state.lifetimeUsage.output += usage.output;
			state.lifetimeUsage.cacheWrite += usage.cacheWrite;
			onStreamUpdate?.();
		},
	};

	return { state, callbacks, getWarnings: () => state.warnings };
}

function buildDetails(
	base: Pick<AgentDetails, "displayName" | "description" | "subagentType" | "modelName" | "tags">,
	record: {
		toolUses: number;
		startedAt: number;
		completedAt?: number;
		status: string;
		error?: string;
		id?: string;
		lifetimeUsage: { input: number; output: number; cacheWrite: number };
		turnCount?: number;
		maxTurns?: number;
		streamingMs?: number;
		session?: unknown;
	},
	activity?: AgentActivity & { durationMs?: number },
): AgentDetails {
	const session = activity?.session ?? record.session;
	const contextUsage = session ? getSessionContextUsage(session as SessionLike) : null;
	return {
		...base,
		toolUses: record.toolUses,
		context: formatContext(contextUsage),
		outputTokens: record.lifetimeUsage.output,
		streamingMs: activity?.streamingMs ?? record.streamingMs,
		turnCount: activity?.turnCount ?? record.turnCount,
		maxTurns: activity?.maxTurns ?? record.maxTurns,
		durationMs: activity?.durationMs ?? (record.completedAt ?? Date.now()) - record.startedAt,
		status: record.status as AgentDetails["status"],
		agentId: record.id,
		error: record.error,
	};
}
