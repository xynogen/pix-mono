/**
 * pix-gate — Pi extension
 *
 * Intercepts shell `tool_call` events (bash, powershell, proc) and gates
 * dangerous commands behind a TUI confirmation dialog before they run. Also
 * gates secret paths for the read/write/edit/grep/find/ls tools.
 *
 * Severity tiers (user always has final say via dialog):
 *   critical  — red, deny-first dialog
 *   dangerous — yellow, deny-first dialog
 *   risky     — allow-first dialog
 *   sudo      — hard block, must use sudo_run tool instead (no bypass)
 *   No-UI fallback: critical/dangerous and protected paths auto-block (can't show dialog)
 *
 * Config: ~/.pi/agent/pix.json (the `gate` section)
 *   guardrails: "off"              — disable built-in rules entirely
 *   extraRules: [{ pattern, flags?, severity?, reason? }]  — append extra rules
 *   autoApprove: ["regex"]         — bypass gate for matching simple commands
 *                                    (never for chained commands or the circuit breaker)
 */

import { noticeIcon, paint } from "@xynogen/pix-pretty/host-ui";
import { icon } from "@xynogen/pix-pretty/icon-catalog";
import { intentLine } from "@xynogen/pix-pretty/shell-tool";
import { getUnattendedMode } from "@xynogen/pix-runtime";
import { runBinary } from "@xynogen/pix-runtime/exec";
import {
	type GateGrant,
	gateGrant,
	isGranted,
	queueGatePrompt,
} from "@xynogen/pix-runtime/gate-grant";
import type { ExtensionAPI, ExtensionContext } from "@xynogen/pix-runtime/host";
import { once } from "@xynogen/pix-runtime/once";
import { PATH_ACCESS, type PathDecision, type PathRequest } from "@xynogen/pix-runtime/path-access";
import { currentPlatform } from "@xynogen/pix-runtime/platform";
import {
	type BashCommandCheck,
	buildRules,
	canAutoApprove,
	classify,
	classifyBash,
	classifyPath,
	escalatePush,
	isCircuitBreaker,
	isSshCommand,
	isSudoCommand,
	loadUserConfig,
	type PathRule,
	type Rule,
	shellPaths,
	unattendedGateDecision,
} from "./lib.ts";
import {
	type Concern,
	commandConcern,
	PATH_SEVERITY_ICON,
	pathConcern,
	promptConcerns,
	SEVERITY_TIER,
} from "./prompt.ts";
import { registerProjectTrust } from "./trust.ts";
import registerUnattended from "./unattended.ts";

export default function pixGate(pi: ExtensionAPI): void {
	once(pi, "pix-gate", () => register(pi));
}

/** What every check reads; built once per extension instance. */
interface Gate {
	pi: ExtensionAPI;
	rules: Rule[];
	autoApprove: RegExp[];
	pathRules: PathRule[];
}

/** The shell gate's answer. Only an explicit "allow" lets a command run. */
type Verdict = { outcome: "allow" } | { outcome: "block"; reason: string };

/** One gated shell command. `bash` is the AST check; other shells have none. */
interface ShellCall {
	toolName: string;
	command: string;
	bash: BashCommandCheck | undefined;
	ctx: ExtensionContext;
	/** The model's own words for why it runs this. */
	intent: string;
}

const ALLOW: Verdict = { outcome: "allow" };
const block = (reason: string): Verdict => ({ outcome: "block", reason });

// Privileged auth tools that must not run raw in bash (interactive password /
// passphrase can't be auto-typed there). Each redirects to its dedicated tool
// ONLY when that tool is installed. pix-nudge handles the non-privileged
// read/ls/grep/find/edit stand-ins.
const AUTH_REDIRECTS = [
	{
		match: isSudoCommand,
		tool: "sudo_run",
		label: "sudo",
		hint: "For a root-owned local file use sudo_run read/write/edit (hashline or oldText/newText) instead of crafting sed/tee.",
	},
	{
		match: isSshCommand,
		tool: "ssh_run",
		label: "ssh",
		hint: "For remote files use ssh_run read/write/edit, adding sudo:true for root-owned ones, instead of crafting sed/tee.",
	},
] as const;

// grep/find/ls take a directory, so `~/.ssh` also tests as `~/.ssh/`.
const PATH_TOOLS: Record<string, "read" | "write"> = {
	read: "read",
	grep: "read",
	find: "read",
	ls: "read",
	write: "write",
	edit: "write",
};
const DIR_TOOLS = new Set(["grep", "find", "ls"]);
const PATH_ORDER = { block: 0, warn: 1, info: 2 } as const;

// The unified command gate also covers pix-proc's `proc` tool: its `start`
// action carries a shell command in `event.input.command`, identical to bash.
// proc's other actions (list/logs/stop/rm) carry no command and pass straight
// through. Install pix-proc without pix-gate = ungated, same as bash.
// Pi's built-in `powershell` tool uses the same `input.command` shape.
const GATED_COMMAND_TOOLS = new Set(["bash", "proc", "powershell"]);

// Is a tool registered (active or gated)? ssh_run/sudo_run are opt-in and
// absent when pix-ssh/pix-sudo aren't installed — only redirect toward a
// tool that actually exists, else the bash form is the only path.
function isRegistered(pi: ExtensionAPI, name: string): boolean {
	try {
		return (pi.getAllTools?.() ?? []).some((t) => t.name === name);
	} catch {
		return false;
	}
}

// A path with a dedicated tool (`.env` → read_env) is hard-blocked toward it, like
// AUTH_REDIRECTS: the tool gates disclosure per variable, so prompting for the whole
// file only invites a timeout. Without that tool the normal path prompt applies.
function toolRedirect(pi: ExtensionAPI, hit: PathRule, path: string): string | undefined {
	return hit.tool && isRegistered(pi, hit.tool)
		? `[PATH:${hit.severity.toUpperCase()}] ${hit.reason} — ${path}. Use the ${hit.tool} tool instead; it reveals only the variables the user approves.`
		: undefined;
}

// ── Path protection (file tools — shell tools handled below) ───
async function checkPaths(
	{ pi, pathRules }: Gate,
	{ paths: targets, op, context: ctx, signal }: PathRequest,
): Promise<PathDecision> {
	if (getUnattendedMode(pi.events) === "nuclear") return { approved: true, reason: "Nuclear mode" };
	const hits = targets
		.map((p) => ({ p, h: classifyPath(p, op, pathRules) }))
		.filter((x): x is { p: string; h: NonNullable<typeof x.h> } => x.h !== undefined)
		.sort((a, b) => PATH_ORDER[a.h.severity] - PATH_ORDER[b.h.severity]);
	// A dedicated tool wins over any dialog, wherever its path is in the list.
	for (const { p, h } of hits) {
		const redirect = toolRedirect(pi, h, p);
		if (redirect) return { approved: false, reason: redirect };
	}

	// Every path is decided on its own: approving one must not allow the others.
	let decision: PathDecision = { approved: true, reason: "No protected path" };
	const decided = new Set<string>();
	for (const { p: path, h: hit } of hits) {
		// A directory tool lists its path twice, with and without the trailing `/`.
		const key = path.replace(/[\\/]$/, "");
		if (decided.has(key)) continue;
		decided.add(key);
		decision = await decidePath(pi, hit, path, { op, context: ctx, signal });
		if (!decision.approved) return decision;
	}
	return decision;
}

/** Decide one protected path: notify, unattended mode, no UI, then the prompt. */
async function decidePath(
	pi: ExtensionAPI,
	hit: PathRule,
	path: string,
	{ op, context: ctx, signal }: Pick<PathRequest, "op" | "context" | "signal">,
): Promise<PathDecision> {
	const parent = parentOf(ctx);
	const events = parent?.events ?? pi.events;
	if (hit.severity === "info") {
		ctx.ui.notify(`${noticeIcon(ctx, PATH_SEVERITY_ICON.info)}${hit.reason}: ${path}`, "info");
		return { approved: true, reason: hit.reason };
	}

	const unattended = unattendedGateDecision(events, SEVERITY_TIER[hit.severity]);
	if (unattended === "allow") return { approved: true, reason: "Auto-approved" };
	if (unattended === "deny") {
		return {
			approved: false,
			reason: `[AFK][PATH:${hit.severity.toUpperCase()}] ${hit.reason}`,
		};
	}

	if (!ctx.hasUI && !parent)
		return {
			approved: false,
			reason: `[PATH:${hit.severity.toUpperCase()}] ${hit.reason} (no UI)`,
		};

	const concern = pathConcern(hit, path, op);
	const decision = await ask(ctx, parent, (ui) =>
		promptConcerns(ui, [concern], events, signal, undefined, parent?.label),
	);
	if (!decision.approved)
		return {
			approved: false,
			reason: `[PATH] ${decision.reason}: ${hit.reason}`,
		};
	return decision;
}

/** Paths a file tool names; a directory tool's path also tests with a trailing `/`. */
function fileTargets(tool: string, input: Record<string, unknown>): string[] {
	const raw = [input.path, input.file_path, ...(Array.isArray(input.paths) ? input.paths : [])];
	return raw
		.filter((p): p is string => typeof p === "string" && p.length > 0)
		.flatMap((p) => (DIR_TOOLS.has(tool) ? [p, `${p.replace(/[\\/]$/, "")}/`] : [p]));
}

// ── Unified bash gate (path + command concerns in ONE dialog) ───────────

/**
 * Every path and command concern of one shell command. `blocked` is a hard block
 * from a path with a dedicated tool; info paths only notify.
 */
function collectConcerns(
	{ pi, pathRules }: Gate,
	{ toolName, command, bash, ctx }: ShellCall,
	rule: Rule | undefined,
): { blocked: string } | { concerns: Concern[]; sshInfoSteer: string } {
	const concerns: Concern[] = [];

	// Path concerns. Git Bash and nested Windows shells use `\` as a separator.
	const windows =
		!bash?.parsed ||
		currentPlatform().os === "win32" ||
		(bash.units ?? []).some((u) => /(?:^|[\s/])(?:pwsh|powershell|cmd)(?:\.exe)?(?:\s|$)/i.test(u));
	const { paths: candidates, writes } = shellPaths(command, bash?.units ?? [], windows);
	const opFor = (p: string): "read" | "write" => (writes.has(p) ? "write" : "read");

	// Steer a blocked ssh-config read toward the dedicated `ssh info` tool
	// (ssh_run action:"info"), which reads the effective config without touching
	// ~/.ssh directly. Only when ssh_run is installed. Appended to the block
	// reason so the model reads it and stops retrying with awk/grep/raw ssh.
	const readsSshConfig = candidates.some((p) => /(^|\/)\.ssh\/config\b/i.test(p));
	const sshInfoSteer =
		readsSshConfig && isRegistered(pi, "ssh_run")
			? ' Use the ssh_run tool with action:"info" to read the effective SSH config instead of reading ~/.ssh/config in bash.'
			: "";
	for (const p of candidates) {
		const hit = classifyPath(p, opFor(p), pathRules);
		if (!hit) continue;
		const redirect = toolRedirect(pi, hit, p);
		if (redirect) return { blocked: redirect };
		if (hit.severity === "info") {
			ctx.ui.notify(`${noticeIcon(ctx, PATH_SEVERITY_ICON.info)}${hit.reason}: ${p}`, "info");
			continue;
		}
		concerns.push(pathConcern(hit, p, `${toolName} ${opFor(p)}`));
	}

	// Command concern.
	const cmdHit = rule;
	if (cmdHit) concerns.push(commandConcern(cmdHit));

	return { concerns, sshInfoSteer };
}

/**
 * Privileged auth redirect — hard block, no prompt, no bypass. Even YOLO
 * cannot run bare sudo/ssh in bash (password/passphrase can't be auto-typed);
 * it must use the dedicated tool. Only fires when that tool is installed.
 * Returns the block reason; `undefined` means "not redirected", not "allowed".
 */
function authRedirectReason(
	{ pi }: Gate,
	{ toolName, command, bash }: ShellCall,
): string | undefined {
	for (const redirect of AUTH_REDIRECTS) {
		const runs = bash?.[redirect.label] ?? redirect.match(command);
		if (!runs || !isRegistered(pi, redirect.tool)) continue;
		if (unattendedGateDecision(pi.events, SEVERITY_TIER.dangerous) === "deny") {
			return `[AFK] ${redirect.label} is denied while user is away.`;
		}
		// One surface only: the block reason renders as the tool-error card and
		// reaches the model. A separate notify would duplicate the warning.
		return `DANGEROUS — use the ${redirect.tool} tool instead of ${redirect.label} in ${toolName} (it handles auth securely). ${redirect.hint}`;
	}
	return undefined;
}

/** The parent's dialogs and mode, for a subagent session that has no UI of its own. */
function parentOf(ctx: ExtensionContext): GateGrant | undefined {
	return ctx.hasUI ? undefined : gateGrant(ctx.sessionManager?.getSessionId() ?? "");
}

function ask<T>(
	ctx: ExtensionContext,
	parent: GateGrant | undefined,
	prompt: (ui: ExtensionContext["ui"]) => Promise<T>,
): Promise<T> {
	if (!parent) return prompt(ctx.ui);
	return queueGatePrompt(() => prompt(parent.ui));
}

function notifyApproved(ctx: ExtensionContext, highest: Concern): void {
	const severityColor =
		highest.tier >= SEVERITY_TIER.block
			? "error"
			: highest.tier >= SEVERITY_TIER.dangerous
				? "warning"
				: "accent";
	ctx.ui.notify(
		noticeIcon(ctx, highest.icon) +
			paint(ctx, severityColor, `Approved ${highest.label.toLowerCase()} command`),
		"info",
	);
}

/** Unattended mode, then auto-approve, then no-UI, then the prompt. */
async function decideConcerns(
	{ pi, autoApprove }: Gate,
	{ command, bash, ctx, intent }: ShellCall,
	{ concerns, sshInfoSteer }: { concerns: Concern[]; sshInfoSteer: string },
): Promise<Verdict> {
	const highest = concerns.reduce((a, b) => (a.tier > b.tier ? a : b));
	const parent = parentOf(ctx);
	const events = parent?.events ?? pi.events;
	const breaker = bash?.circuitBreaker ?? isCircuitBreaker(command);

	// Circuit breaker: catastrophic commands never auto-approve, even under YOLO.
	// They fall through to the interactive dialog (or the no-UI block below).
	if (breaker && unattendedGateDecision(events, highest.tier) === "allow") {
		ctx.ui.notify(
			`${noticeIcon(ctx, icon("status.blocked"))}${paint(ctx, "error", "CIRCUIT BREAKER")} — refused even under YOLO; confirm manually`,
			"error",
		);
	}
	const unattended = breaker ? undefined : unattendedGateDecision(events, highest.tier);
	if (unattended === "allow") return ALLOW;
	if (unattended === "deny") {
		return block(`[AFK][${highest.label}] ${highest.detail}${sshInfoSteer}`);
	}

	if (canAutoApprove(command, autoApprove, breaker)) return ALLOW;

	// A spawn grant covers commands only: never protected paths, critical rules or the breaker.
	const grantable =
		!breaker && highest.tier < SEVERITY_TIER.block && concerns.every((c) => !c.pathMatch);
	if (parent && grantable && isGranted(command, parent.commands)) return ALLOW;

	// No UI: block protected paths (like the file tools) and dangerous+ commands; risky passes.
	if (!ctx.hasUI && !parent) {
		if (highest.tier >= SEVERITY_TIER.warn) {
			return block(
				`[${highest.label}] ${highest.detail} (no UI, auto-blocked). This needs user approval and no UI is available: report back or use a safer command. Do not try to bypass the gate.${sshInfoSteer}`,
			);
		}
		return ALLOW;
	}

	const decision = await ask(ctx, parent, (ui) =>
		promptConcerns(ui, concerns, events, ctx.signal, command, parent?.label, intent),
	);

	if (!decision.approved) {
		ctx.ui.notify(
			`${noticeIcon(ctx, highest.icon)}${decision.reason}: ${highest.detail}`,
			"warning",
		);
		return block(`[${highest.label}] ${decision.reason}${sshInfoSteer}`);
	}

	notifyApproved(ctx, highest);
	return ALLOW;
}

/** The checked-out branch; undefined when git cannot tell. */
async function currentBranch(cwd: string, dir?: string): Promise<string | undefined> {
	const args = [...(dir ? ["-C", dir] : []), "branch", "--show-current"];
	const result = await runBinary("git", args, { cwd, timeoutMs: 2_000 }).catch(() => undefined);
	return result?.code === 0 ? result.stdout.trim() : undefined;
}

/** One shell command: path redirects, then auth redirects, then the concerns. */
async function checkCommand(
	gate: Gate,
	toolName: string,
	command: string,
	ctx: ExtensionContext,
	intent: string,
): Promise<Verdict> {
	// Bash uses its AST; other shells keep the full-string rules.
	const bash =
		toolName === "powershell" || (toolName === "proc" && currentPlatform().os === "win32")
			? undefined
			: await classifyBash(command, gate.rules);

	const call: ShellCall = { toolName, command, bash, ctx, intent };

	const rule = await escalatePush(
		bash ? bash.rule : classify(command, gate.rules),
		bash?.units ?? [command],
		(dir) => currentBranch(ctx.cwd, dir),
	);
	const found = collectConcerns(gate, call, rule);
	if ("blocked" in found) return block(found.blocked);

	// Runs before the empty-concerns exit: plain `ssh host` matches no rule.
	const redirect = authRedirectReason(gate, call);
	if (redirect) return block(redirect);

	if (found.concerns.length === 0) return ALLOW;
	return decideConcerns(gate, call, found);
}

function register(pi: ExtensionAPI): void {
	// Two-choice project-trust prompt (Trust / Do not trust) replacing Pi's five.
	registerProjectTrust(pi);
	// /afk, /yolo, /nuclear: the session modes these gates read.
	registerUnattended(pi);

	const gate: Gate = { pi, ...buildRules(loadUserConfig()) };

	pi.events.on(PATH_ACCESS, (raw) => {
		const request = raw as PathRequest;
		request.decision = checkPaths(gate, request);
	});

	pi.on("tool_call", async (event, ctx) => {
		const tool = String(event.toolName);
		const op = PATH_TOOLS[tool];
		if (!op) return undefined;
		const paths = fileTargets(tool, event.input as Record<string, unknown>);
		const decision = await checkPaths(gate, { paths, op, context: ctx, signal: ctx.signal });
		return decision.approved ? undefined : { block: true, reason: decision.reason };
	});

	pi.on("tool_call", async (event, ctx) => {
		if (getUnattendedMode(pi.events) === "nuclear") return undefined;
		const toolName = String(event.toolName);
		if (!GATED_COMMAND_TOOLS.has(toolName)) return undefined;

		const input = event.input as Record<string, unknown>;
		const command = String(input.command ?? "");
		if (!command.trim()) return undefined;

		const verdict = await checkCommand(gate, toolName, command, ctx, intentLine(input.reason));
		return verdict.outcome === "allow" ? undefined : { block: true, reason: verdict.reason };
	});
}
