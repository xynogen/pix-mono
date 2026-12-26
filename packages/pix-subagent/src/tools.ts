/**
 * tools.ts — The 4 LLM-callable tool definitions:
 *   agent          — spawn a sub-agent (fg or bg)
 *   agent_control  — discover, inspect, steer, or stop agents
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
import { hideCollapsedToolCall, renderCall, renderTitle } from "@xynogen/pix-pretty/render-row";
import { getTextContent, makeErrorResult } from "@xynogen/pix-pretty/result";
import { Text, truncateToWidth } from "@xynogen/pix-pretty/tui";
import { describeActivity, formatContext } from "@xynogen/pix-pretty/widget-format";
import { type CollapseState, tickCollapse } from "@xynogen/pix-runtime/collapse";
import { getErrorMessage } from "@xynogen/pix-runtime/errors";
import { defineTool } from "@xynogen/pix-runtime/host";
import { agentDir, projectRel } from "@xynogen/pix-runtime/paths";
import { Type } from "typebox";
import { type AgentManager, DEFAULT_MAX_RETAINED } from "./agent-manager.ts";
import {
	getAgentConversation,
	getAgentLastTurns,
	normalizeMaxTurns,
	SUBAGENT_TOOL_NAMES,
} from "./agent-runner.ts";
import { BUILTIN_TOOL_NAMES, getAgentConfig, getAvailableTypes, getConfig } from "./agent-types.ts";
import { resolveAgentInvocationConfig } from "./invocation-config.ts";
import {
	listAvailable,
	type ModelEntry,
	type ModelRegistry,
	resolveModel,
} from "./model-resolver.ts";
import {
	agentFinishedParts,
	formatAgentCall,
	formatAgentFinishedLine,
	formatAgentRunningLine,
	renderAgentUtilityResult,
} from "./tool-render.ts";
import type {
	AgentActivity,
	AgentDetails,
	AgentInfoResultDetails,
	AgentInvocation,
	AgentResultDetails,
	AgentSteerResultDetails,
} from "./types.ts";
import { getSessionContextUsage, type SessionLike } from "./usage.ts";

export {
	describeActivity,
	fmtTokenCount,
	formatContext,
	formatMs,
	formatSpeed,
	formatTokens,
	formatToolUses,
	formatTurns,
	SPINNER,
	TOOL_DISPLAY,
} from "@xynogen/pix-pretty/widget-format";
export {
	formatAgentCall,
	formatAgentCompletedLine,
	formatAgentFinishedLine,
	formatAgentRunningLine,
} from "./tool-render.ts";
export type { AgentActivity, AgentDetails, Theme } from "./types.ts";

function textResult(
	msg: string,
	details?: AgentDetails | AgentInfoResultDetails | AgentResultDetails | AgentSteerResultDetails,
) {
	return {
		content: [{ type: "text" as const, text: msg }],
		details: details as unknown,
	};
}

/** Strip provider prefix + date suffix for a compact model label. e.g. "anthropic/claude-haiku-4-5-20251001" → "haiku-4-5" */
export function shortModelLabel(model: { provider: string; id: string; name?: string }): string {
	// prefer name, strip "Claude " prefix
	if (model.name) return model.name.replace(/^Claude\s+/i, "").toLowerCase();
	const id = model.id.replace(/-\d{8}$/, ""); // strip date suffix
	return id;
}

// ── compact tool description + on-demand discovery ──────────────────────────

export function buildAgentToolDescription(): string {
	return "Launch a sub-agent only for delegated work; use direct tools for known tasks. Call agent_control(action:'info') to discover types, models, or active IDs. Keep prompts self-contained and never fork/inherit parent context. Use thinking medium or high; anything above high requires prior user approval after a concrete benefit and cost/latency justification. Omit model to inherit the parent model.";
}

export function agentTypeGuidance(): string {
	return `Pass one type name to agent.type. Custom agents: ${projectRel("agents")}/*.md or ${agentDir()}/agents/*.md (project overrides global).`;
}

function normalizeQuery(query: unknown): string {
	return typeof query === "string" ? query.trim().toLocaleLowerCase() : "";
}

function boundedLimit(limit: unknown): number {
	return typeof limit === "number" && Number.isFinite(limit)
		? Math.max(1, Math.min(50, Math.floor(limit)))
		: 20;
}

export function listAgentTypes(query?: string, limit = 20): string[] {
	const needle = normalizeQuery(query);
	return getAvailableTypes()
		.map((name) => {
			const cfg = getAgentConfig(name);
			const description = (cfg?.description ?? name).replace(/\s+/g, " ").trim();
			const tools = cfg?.builtinToolNames;
			return {
				name,
				line: `- ${name}: ${description} (tools:${!tools || tools.length === BUILTIN_TOOL_NAMES.length ? "*" : tools.join(",")})`,
				search: `${name} ${description}`.toLocaleLowerCase(),
			};
		})
		.filter((entry) => !needle || entry.search.includes(needle))
		.slice(0, boundedLimit(limit))
		.map((entry) => entry.line);
}

export function listAgentModels(registry: ModelRegistry, query?: string, limit = 20): string[] {
	const needle = normalizeQuery(query);
	return listAvailable(registry)
		.filter((line) => !needle || line.toLocaleLowerCase().includes(needle))
		.slice(0, boundedLimit(limit));
}

export function describeParentModel(registry: ModelRegistry, model?: ModelEntry): string {
	if (!model) return "unknown";
	const id = `${model.provider}/${model.id}`;
	return listAvailable(registry).find((line) => line === id || line.startsWith(`${id}  —`)) ?? id;
}

export function createAgentInfoTool(reloadCustomAgents: () => void, manager?: AgentManager) {
	return defineTool({
		name: "agent_info",
		label: "Agent Info",
		renderShell: "self",
		description:
			"List runtime agent types, available models, or agent IDs (running plus retained finished).",
		parameters: Type.Object({
			kind: Type.Enum(["types", "models", "active"] as const, {
				type: "string",
				description:
					'Catalog: "types" = roles/tools; "models" = available models; "active" = agent IDs (running/queued plus retained finished, so completed IDs stay recoverable).',
			}),
			query: Type.Optional(Type.String({ description: "Optional text filter." })),
			limit: Type.Optional(
				Type.Number({
					description: "Maximum results (default 20, max 50).",
					minimum: 1,
					maximum: 50,
				}),
			),
		}),
		renderCall(args, theme, renderCtx) {
			const text = new Text("", 0, 0);
			if (
				hideCollapsedToolCall(renderCtx.state as CollapseState, renderCtx.expanded, (value) =>
					text.setText(value),
				)
			)
				return text;
			const kind = String(args.kind ?? "types");
			const query = typeof args.query === "string" && args.query ? ` “${args.query}”` : "";
			text.setText(`${renderTitle(theme, "agent_info", renderCtx)} ${kind}${query}`);
			return text;
		},

		renderResult(result, { expanded, isPartial }, theme, renderCtx) {
			return renderAgentUtilityResult(result, expanded, isPartial, theme, renderCtx);
		},

		async execute(_toolCallId, params, _signal, _onUpdate, ctx) {
			const query = params.query as string | undefined;
			const limit = boundedLimit(params.limit);
			if (params.kind === "types") reloadCustomAgents();
			let lines: string[];
			let rows: AgentInfoResultDetails["rows"];
			let heading: string;
			let guidance: string;
			let parent = "";
			if (params.kind === "models") {
				lines = listAgentModels(ctx.modelRegistry, query, limit);
				heading = "Available models";
				guidance =
					"Pass provider/id or a fuzzy name to agent.model; omit model to inherit the parent.";
				parent = `Current parent: ${describeParentModel(ctx.modelRegistry, ctx.model)}\n\n`;
			} else if (params.kind === "active") {
				const needle = normalizeQuery(query);
				// Show running/queued first, then retained finished agents (still in the
				// ring buffer) so their IDs stay recoverable for agent_control result.
				const rank = (s: string) => (s === "running" || s === "queued" ? 0 : 1);
				rows = (manager?.listAgents() ?? [])
					.sort((a, b) => rank(a.status) - rank(b.status))
					.map((record) => ({
						id: record.id,
						status: record.status,
						type: record.type,
						modelName: record.invocation?.modelName,
						description: record.description,
					}))
					.filter(
						(row) =>
							!needle ||
							`${row.id} ${row.status} ${row.type} ${row.modelName ?? ""} ${row.description}`
								.toLocaleLowerCase()
								.includes(needle),
					)
					.slice(0, limit);
				lines = rows.map(
					(row) =>
						`${row.id}  — ${row.status} · ${row.type}${row.modelName ? ` [${row.modelName}]` : ""} · ${row.description}`,
				);
				heading = "Agents";
				guidance = "Pass an ID to agent_control with action steer/stop/result.";
			} else {
				lines = listAgentTypes(query, limit);
				heading = "Available agent types";
				guidance = agentTypeGuidance();
			}
			return textResult(
				`${parent}${heading}${query ? ` matching “${query}”` : ""}:\n${lines.join("\n") || "(none)"}\n\n${guidance}`,
				{
					_type: "agent-info",
					kind: params.kind,
					query,
					count: lines.length,
					rows,
					guidance,
				},
			);
		},
	});
}

// ── agent_control tool ───────────────────────────────────────────────────────

export function createAgentControlTool(
	manager: AgentManager,
	agentActivity: Map<string, AgentActivity>,
	reloadCustomAgents: () => void,
) {
	const info = createAgentInfoTool(reloadCustomAgents, manager);
	const result = createAgentResultTool(manager, agentActivity);
	const steer = createAgentSteerTool(manager);
	return defineTool({
		name: SUBAGENT_TOOL_NAMES.CONTROL,
		label: "Agent Control",
		renderShell: "self",
		description:
			"Inspect agent types/models/active IDs, retrieve output, redirect a running agent, or stop it.",
		parameters: Type.Object({
			action: Type.Enum(["info", "result", "steer", "stop"] as const, {
				type: "string",
				description: "Operation to perform.",
			}),
			kind: Type.Optional(
				Type.Enum(["types", "models", "active"] as const, {
					type: "string",
					description: "For info: catalog to list. Defaults to active.",
				}),
			),
			agent_id: Type.Optional(Type.String({ description: "For result/steer/stop: agent ID." })),
			message: Type.Optional(Type.String({ description: "For steer: instruction to inject." })),
			force: Type.Optional(
				Type.Boolean({
					description:
						"For stop: force-kill immediately instead of the default graceful stop (which asks the agent to summarize its progress first, so partial work isn't lost).",
				}),
			),
			query: Type.Optional(Type.String({ description: "For info: optional text filter." })),
			limit: Type.Optional(
				Type.Number({ description: "For info: max results (default 20, max 50).", minimum: 1 }),
			),
			verbose: Type.Optional(
				Type.Boolean({ description: "For result: return full conversation history." }),
			),
			turns: Type.Optional(
				Type.Number({ description: "For result: return only last N turns.", minimum: 1 }),
			),
		}),
		renderCall: renderCall(
			"agent_control",
			(args) =>
				args.action === "info" || !args.action
					? String(args.kind ?? "active")
					: String(args.agent_id ?? ""),
			(args) => String(args.action ?? "info"),
		),
		renderResult(result, { expanded, isPartial }, theme, renderCtx) {
			return renderAgentUtilityResult(result, expanded, isPartial, theme, renderCtx);
		},
		async execute(toolCallId, params, signal, onUpdate, ctx) {
			if (params.action === "info") {
				return info.execute(
					toolCallId,
					{ kind: params.kind ?? "active", query: params.query, limit: params.limit },
					signal,
					onUpdate,
					ctx,
				);
			}
			if (!params.agent_id)
				return makeErrorResult(`Missing required 'agent_id' for ${params.action}.`, undefined);
			if (params.action === "result") {
				return result.execute(
					toolCallId,
					{
						agent_id: params.agent_id,
						verbose: params.verbose,
						turns: params.turns,
					},
					signal,
					onUpdate,
					ctx,
				);
			}
			return steer.execute(
				toolCallId,
				{
					agent_id: params.agent_id,
					action: params.action,
					message: params.message,
					force: params.force,
				},
				signal,
				onUpdate,
				ctx,
			);
		},
	});
}

// ── agent tool ───────────────────────────────────────────────────────────────

export function createAgentTool(
	pi: Parameters<typeof manager.spawn>[0],
	manager: AgentManager,
	agentActivity: Map<string, AgentActivity>,
	reloadCustomAgents: () => void,
) {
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

		renderCall(args, theme, renderCtx) {
			if ((renderCtx.state as CollapseState).collapsed && !renderCtx.expanded)
				return new Text("", 0, 0);
			const input = args as Record<string, unknown>;
			const header = formatAgentCall(input, theme, false).replace(
				theme.fg("toolTitle", theme.bold("agent")),
				renderTitle(theme, "agent", renderCtx),
			);
			if (typeof input.prompt !== "string" || !input.prompt) return new Text(header, 0, 0);
			return commandPreview(
				header,
				input.prompt,
				undefined,
				theme,
				renderCtx.state,
				renderCtx.invalidate,
				renderCtx.expanded,
				3,
				renderCtx,
			);
		},

		renderResult(result, { expanded, isPartial }, theme, renderCtx) {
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
				let terminalLine: string | undefined;
				const launchedLine = theme.fg(
					"dim",
					`  ⎿  Launched${details.modelName ? ` ${theme.fg("muted", `[${details.modelName}]`)}` : ""} — result auto-delivered on completion`,
				);
				return {
					render: (width: number) => {
						if (terminalLine) return [truncateToWidth(terminalLine, width)];
						const record = manager.getRecord(details.agentId as string);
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
				((details.status === "aborted" || details.status === "stopped") &&
					renderCtx.isError === true)
			)
				return frameToolResult(component, theme, true);
			return component;
		},

		async execute(_toolCallId, params, signal, onUpdate, ctx) {
			if (params.remind !== undefined && typeof params.remind !== "boolean") {
				return { ...textResult("remind must be a boolean."), isError: true };
			}
			reloadCustomAgents();

			// Resolve agent type — accept the new `type` key, with the legacy
			// `subagent_type` spelling kept as a fallback so RPC/older callers
			// and persisted invocations don't break. The typed schema no longer
			// declares the legacy key, so read it via a loose record view.
			const looseParams = params as Record<string, unknown>;
			const rawType =
				(params.type as string | undefined) ??
				(looseParams.subagent_type as string | undefined) ??
				"general";
			const resolvedKey =
				getAvailableTypes().find((t) => t.toLowerCase() === rawType.toLowerCase()) ?? rawType;
			const subagentType = getAvailableTypes().includes(resolvedKey) ? resolvedKey : "general";
			const fellBack = subagentType === "general" && resolvedKey !== "general";

			const displayName = getConfig(subagentType).displayName;
			const customConfig = getAgentConfig(subagentType);

			// Accept new short keys plus the legacy long spellings (backward compat).
			const resolvedConfig = resolveAgentInvocationConfig(customConfig, {
				model: params.model as string | undefined,
				thinking: params.thinking as string | undefined,
				turns: params.turns as number | undefined,
				// Legacy spelling — read via the loose view since the schema dropped it.
				max_turns: looseParams.max_turns as number | undefined,
			});

			// Resolve model — ALWAYS compute modelName (the pix twist)
			let model = ctx.model;
			if (resolvedConfig.modelInput) {
				const resolved = resolveModel(resolvedConfig.modelInput, ctx.modelRegistry);
				if (typeof resolved === "string") {
					// Model not found — return error to planner so it can re-pick
					if (resolvedConfig.modelFromParams) return makeErrorResult(resolved, undefined);
					// Config-specified but unavailable: silent fallback to parent
				} else {
					model = resolved;
				}
			}
			// Always set modelName (the twist: visible even when same as parent)
			const modelName = model ? shortModelLabel(model) : undefined;

			if (subagentType === "Mentor" && model && ctx.model) {
				const rejected = mentorGuard(model.id, ctx.model.id, modelName);
				if (rejected) return makeErrorResult(rejected, undefined);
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
				remind: isBackground && params.remind === true,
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

			const launch: AgentLaunch = {
				pi,
				ctx,
				manager,
				agentActivity,
				subagentType,
				prompt: params.prompt as string,
				detailBase,
				spawn: {
					description: params.description as string,
					model,
					maxTurns: effectiveMaxTurns,
					isolated,
					inheritContext,
					thinkingLevel: thinking,
					invocation: agentInvocation,
					allowedToolNames: allowedTools,
				},
			};
			if (isBackground) return launchBackground(launch, agentInvocation.remind === true);
			return runForeground(launch, signal, onUpdate);
		},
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

	// Mark as user-initiated background so the widget lingers the
	// finished line (foreground results show inline in transcript).
	const record = manager.getRecord(id);
	if (record) record.isBackground = true;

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

// ── agent_result tool ────────────────────────────────────────────────────────

export function createAgentResultTool(
	manager: AgentManager,
	agentActivity: Map<string, AgentActivity>,
) {
	return defineTool({
		name: "agent_result",
		label: "Agent Result",
		renderShell: "self",
		description:
			"Retrieve a previous agent result by ID. Results are delivered automatically; do not use this to wait or poll. verbose=true returns full conversation history. turns=N returns only the last N turns — also works for agents stopped or aborted mid-task.",
		parameters: Type.Object({
			agent_id: Type.String({
				description: "The agent ID returned by the agent tool.",
			}),
			verbose: Type.Optional(
				Type.Boolean({
					description:
						"true = full conversation history; false (default) = latest assistant text only.",
				}),
			),
			turns: Type.Optional(
				Type.Number({
					description:
						"Return only the last N turns (assistant + tool activity). Takes precedence over verbose. Useful for recovering partial work from a terminated agent.",
					minimum: 1,
				}),
			),
		}),

		renderCall(args, theme, renderCtx) {
			const text = new Text("", 0, 0);
			if (
				hideCollapsedToolCall(renderCtx.state as CollapseState, renderCtx.expanded, (value) =>
					text.setText(value),
				)
			)
				return text;
			text.setText(
				renderTitle(theme, "agent_result", renderCtx) +
					" " +
					theme.fg("accent", args.agent_id as string),
			);
			return text;
		},

		renderResult(result, { expanded, isPartial }, theme, renderCtx) {
			return renderAgentUtilityResult(result, expanded, isPartial, theme, renderCtx);
		},

		async execute(_toolCallId, params) {
			const id = params.agent_id as string;
			const record = manager.getRecord(id);
			if (!record) {
				return makeErrorResult(
					`Agent not found: "${id}". Only the last ${DEFAULT_MAX_RETAINED} finished agents are kept per session (older ones are evicted), or the ID is wrong.`,
					{
						_type: "agent-result",
						agentId: id,
						status: "not-found",
						verbose: params.verbose === true,
						hasOutput: false,
					},
				);
			}

			// Suppress the pending completion nudge (result was consumed)
			record.resultConsumed = true;

			const turns =
				typeof params.turns === "number" && Number.isFinite(params.turns) && params.turns >= 1
					? Math.floor(params.turns)
					: undefined;
			if (turns != null && record.session) {
				const text = getAgentLastTurns(record.session, turns) || "No conversation history yet.";
				return textResult(text, {
					_type: "agent-result",
					agentId: id,
					status: record.status,
					verbose: false,
					turns,
					hasOutput: text !== "No conversation history yet.",
				});
			}

			if (params.verbose && record.session) {
				const convo = getAgentConversation(record.session);
				const text = convo || "No conversation history yet.";
				return textResult(text, {
					_type: "agent-result",
					agentId: id,
					status: record.status,
					verbose: true,
					hasOutput: Boolean(convo),
				});
			}

			const activity = agentActivity.get(id);
			const output =
				record.status === "running" ? activity?.responseText?.trim() : record.result?.trim();
			const text =
				output ||
				(record.status === "running"
					? "Agent is still running. No output yet."
					: record.error?.trim() || "No output.");
			return textResult(text, {
				_type: "agent-result",
				agentId: id,
				status: record.status,
				verbose: false,
				hasOutput: Boolean(output),
			});
		},
	});
}

// ── agent_steer tool (polymorphic: steer | stop) ────────────────────────────

export function createAgentSteerTool(manager: AgentManager) {
	return defineTool({
		name: "agent_steer",
		label: "Steer Agent",
		renderShell: "self",
		description:
			"Redirect or stop a running agent. steer delivers a message after its current tool call; stop asks it to summarize its progress and finish (pass force: true to hard-kill immediately instead).",
		parameters: Type.Object({
			agent_id: Type.String({ description: "The agent ID to steer or stop." }),
			action: Type.Optional(
				Type.Enum(["steer", "stop"] as const, {
					type: "string",
					description:
						'Required choice when provided. Enter exactly "steer" (default) to redirect with a message or "stop" to halt it (graceful by default: it summarizes progress first; pass force: true to hard-kill).',
					default: "steer",
				}),
			),
			message: Type.Optional(
				Type.String({
					description:
						"The steering message to inject. Required for action='steer', ignored for action='stop'.",
				}),
			),
			force: Type.Optional(
				Type.Boolean({
					description:
						"For action='stop': force-kill immediately. Default (false) is a graceful stop that asks the agent to summarize its progress first, so partial findings aren't thrown away.",
				}),
			),
		}),

		renderCall(args, theme, renderCtx) {
			const text = new Text("", 0, 0);
			if (
				hideCollapsedToolCall(renderCtx.state as CollapseState, renderCtx.expanded, (value) =>
					text.setText(value),
				)
			)
				return text;
			const action = (args.action as string) || "steer";
			const label = action === "stop" ? "agent_stop" : "agent_steer";
			text.setText(
				renderTitle(theme, label, renderCtx) +
					" " +
					theme.fg(action === "stop" ? "error" : "accent", args.agent_id as string),
			);
			return text;
		},

		renderResult(result, { expanded, isPartial }, theme, renderCtx) {
			return renderAgentUtilityResult(result, expanded, isPartial, theme, renderCtx);
		},

		async execute(_toolCallId, params) {
			const id = params.agent_id as string;
			const action = ((params.action as string) || "steer") as "steer" | "stop";
			const details = (outcome: AgentSteerResultDetails["outcome"]): AgentSteerResultDetails => ({
				_type: "agent-steer",
				agentId: id,
				action,
				outcome,
			});
			const record = manager.getRecord(id);
			if (!record) return makeErrorResult(`Agent not found: "${id}".`, details("not-found"));

			// ── stop action ───────────────────────────────────────────
			if (action === "stop") {
				const force = params.force === true;

				// Graceful stop (default): steer a halt-and-summarize message so the
				// agent wraps up and its final summary still fires back, instead of
				// hard-killing mid-task and losing every partial finding.
				if (!force) {
					const outcome = manager.requestStop(id);
					if (outcome === "stopped") {
						return textResult(
							`Agent "${id}" was queued and has been stopped before it started.`,
							details("stopped"),
						);
					}
					if (outcome === "not-running") {
						const existing = record.result ?? "";
						return textResult(
							`Agent "${id}" is not running (status: ${record.status}).${existing ? `\nPartial output:\n${existing}` : ""}`,
							details("already-finished"),
						);
					}
					return textResult(
						`Stop requested for agent "${id}" — it will summarize its progress and finish shortly; the summary is delivered automatically. To force-kill instead, retry with force: true.`,
						details("stopped"),
					);
				}

				// Force-kill: abort immediately, keeping only whatever partial text
				// already streamed out.
				const stopped = manager.abort(id);
				if (!stopped) {
					// Already finished — return whatever result it produced
					const existing = record.result ?? "";
					return textResult(
						`Agent "${id}" is not running (status: ${record.status}).${existing ? `\nPartial output:\n${existing}` : ""}`,
						details("already-finished"),
					);
				}

				// Wait briefly for the session to flush its partial response text
				// into record.result (the .then() handler runs async after abort).
				await new Promise((r) => setTimeout(r, 200));

				const partial = record.result ?? "";
				const lines = [
					`Agent "${id}" force-stopped.`,
					partial
						? `Partial output saved. Use agent_control(action: "result", agent_id: "${id}") to retrieve it.`
						: "No output was captured before the agent was stopped.",
				];
				return textResult(lines.join("\n"), details("stopped"));
			}

			// ── steer action: inject message ──────────────────────────
			const message = params.message as string | undefined;
			if (!message) {
				return makeErrorResult(
					"Missing required 'message' parameter for steer action.",
					details("invalid"),
				);
			}

			if (record.session) {
				try {
					await record.session.steer(message);
					return textResult(`Steering message delivered to agent "${id}".`, details("delivered"));
				} catch (err) {
					return makeErrorResult(
						`Failed to steer agent: ${getErrorMessage(err)}`,
						details("error"),
					);
				}
			}

			// Session not ready yet — queue the steer
			if (!record.pendingSteers) record.pendingSteers = [];
			record.pendingSteers.push(message);
			return textResult(
				`Agent "${id}" session not yet ready. Steer queued and will be delivered on session start.`,
				details("queued"),
			);
		},
	});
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
