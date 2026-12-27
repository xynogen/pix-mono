/**
 * control.ts — the `agent_control` tool: discover, inspect, steer, or stop agents.
 */

import { renderCall } from "@xynogen/pix-pretty/render-row";
import { makeErrorResult } from "@xynogen/pix-pretty/result";
import { getErrorMessage } from "@xynogen/pix-runtime/errors";
import { defineTool, type ExtensionContext } from "@xynogen/pix-runtime/host";
import { agentDir, projectRel } from "@xynogen/pix-runtime/paths";
import { Type } from "typebox";
import { type AgentManager, DEFAULT_MAX_RETAINED } from "./agent-manager.ts";
import { getAgentConversation, getAgentLastTurns, SUBAGENT_TOOL_NAMES } from "./agent-runner.ts";
import { BUILTIN_TOOL_NAMES, getAgentConfig, getAvailableTypes } from "./agent-types.ts";
import { listAvailable, type ModelEntry, type ModelRegistry } from "./model-resolver.ts";
import { renderAgentUtilityResult } from "./tool-render.ts";
import type {
	AgentActivity,
	AgentDetails,
	AgentInfoResultDetails,
	AgentResultDetails,
	AgentSteerResultDetails,
} from "./types.ts";

export function textResult(
	msg: string,
	details?: AgentDetails | AgentInfoResultDetails | AgentResultDetails | AgentSteerResultDetails,
) {
	return {
		content: [{ type: "text" as const, text: msg }],
		details: details as unknown,
	};
}

// ── on-demand discovery ─────────────────────────────────────────────────────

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

function agentInfo(
	params: { kind: AgentInfoResultDetails["kind"]; query?: string; limit?: number },
	ctx: Pick<ExtensionContext, "model" | "modelRegistry">,
	reloadCustomAgents: () => void,
	manager: AgentManager,
) {
	const query = params.query;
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
		guidance = "Pass provider/id or a fuzzy name to agent.model; omit model to inherit the parent.";
		parent = `Current parent: ${describeParentModel(ctx.modelRegistry, ctx.model)}\n\n`;
	} else if (params.kind === "active") {
		const needle = normalizeQuery(query);
		// Show running/queued first, then retained finished agents (still in the
		// ring buffer) so their IDs stay recoverable for agent_control result.
		const rank = (s: string) => (s === "running" || s === "queued" ? 0 : 1);
		rows = manager
			.listAgents()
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
}

function agentResult(
	params: { agent_id: string; verbose?: boolean; turns?: number },
	manager: AgentManager,
	agentActivity: Map<string, AgentActivity>,
) {
	const id = params.agent_id;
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
}

/** Polymorphic: steer | stop. */
async function agentSteer(
	params: { agent_id: string; action: "steer" | "stop"; message?: string; force?: boolean },
	manager: AgentManager,
) {
	const id = params.agent_id;
	const { action } = params;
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
	const message = params.message;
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
			return makeErrorResult(`Failed to steer agent: ${getErrorMessage(err)}`, details("error"));
		}
	}

	// Session not ready yet — queue the steer
	if (!record.pendingSteers) record.pendingSteers = [];
	record.pendingSteers.push(message);
	return textResult(
		`Agent "${id}" session not yet ready. Steer queued and will be delivered on session start.`,
		details("queued"),
	);
}

// ── agent_control tool ───────────────────────────────────────────────────────

export function createAgentControlTool(
	manager: AgentManager,
	agentActivity: Map<string, AgentActivity>,
	reloadCustomAgents: () => void,
) {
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
		async execute(_toolCallId, params, _signal, _onUpdate, ctx) {
			const { action, agent_id, query, limit, verbose, turns, message, force } = params;
			if (action === "info") {
				const kind = params.kind ?? "active";
				return agentInfo({ kind, query, limit }, ctx, reloadCustomAgents, manager);
			}
			if (!agent_id)
				return makeErrorResult(`Missing required 'agent_id' for ${action}.`, undefined);
			if (action === "result")
				return agentResult({ agent_id, verbose, turns }, manager, agentActivity);
			return agentSteer({ agent_id, action, message, force }, manager);
		},
	});
}
