import { stripVTControlCharacters } from "node:util";
import { cardMarkdown, commandCard } from "@xynogen/pix-pretty/command-card";
import { icon } from "@xynogen/pix-pretty/icon-catalog";
import { getTextContent } from "@xynogen/pix-pretty/result";
import { Text } from "@xynogen/pix-pretty/tui";
import { createHash } from "@xynogen/pix-runtime/crypto";
import type { ExtensionAPI, ToolResultEvent } from "@xynogen/pix-runtime/host";

const ID = "pix-loop";
const TASK = "pix-loop-task";
const LIMIT = 2;

type Check = { kind: "Test" | "Build"; exit: number; fingerprint: string };
type Loop = {
	passes: number;
	files: Set<string>;
	check?: Check;
	freshCheck: boolean;
	priorFailures: Set<string>;
	stop?: string;
};

function shellCheck(event: ToolResultEvent): Check | undefined {
	if (event.toolName !== "bash" && event.toolName !== "powershell") return;
	const command = event.input.command;
	if (typeof command !== "string" || /[\r\n;&|<>$`]/.test(command)) return;
	const match = command
		.trim()
		.match(/^(?:(?:bun|npm|pnpm|yarn)\s+(?:run\s+)?|(?:cargo|go)\s+)(test|build)(?:\s|$)/i);
	const kind = match
		? match[1]?.toLowerCase() === "test"
			? "Test"
			: "Build"
		: /^pytest(?:\s|$)/.test(command.trim())
			? "Test"
			: undefined;
	if (!kind) return;
	const data = event.structuredContent;
	const details = event.details;
	const exit =
		data && typeof data === "object" && "exit_code" in data
			? data.exit_code
			: details && typeof details === "object" && "exitCode" in details
				? details.exitCode
				: undefined;
	if (typeof exit !== "number" || !Number.isInteger(exit) || (event.isError && exit === 0)) return;
	// ponytail: matching output is a repeat signal, not root-cause equivalence; the model checks that in context.
	const fingerprint = createHash("sha256")
		.update(JSON.stringify([command.trim(), exit]))
		.update(stripVTControlCharacters(getTextContent(event)).trim())
		.digest("hex");
	return { kind, exit, fingerprint };
}

function trackResult(loop: Loop, event: ToolResultEvent): void {
	if (!event.isError && (event.toolName === "edit" || event.toolName === "write")) {
		if (typeof event.input.path === "string") loop.files.add(event.input.path);
	}
	const check = shellCheck(event);
	if (check) {
		loop.check = check;
		loop.freshCheck = true;
	} else if (
		event.isError &&
		/\b(?:blocked|denied|approval required)\b/i.test(getTextContent(event))
	) {
		loop.stop = "A tool call was blocked or denied.";
	}
}

type Summary = {
	passes: number;
	files: string[];
	check?: Pick<Check, "kind" | "exit">;
	stop?: string;
};

export default function registerLoop(pi: ExtensionAPI): void {
	let loop: Loop | undefined;
	for (const type of [TASK, ID])
		pi.registerMessageRenderer(type, (message, _options, theme) => {
			const text = typeof message.content === "string" ? message.content : "";
			return new Text(`${theme.fg("accent", `${icon("mode.loop")} Loop`)}\n${text}`, 1, 0);
		});
	pi.registerEntryRenderer<Summary>(ID, ({ data }, _options, theme) => {
		if (!data) return;
		const { check, stop, passes, files } = data;
		const card = commandCard(theme, {
			title: "LOOP",
			status: stop || check?.exit ? "warning" : check ? "success" : "warning",
			meta: [
				passes === 0 ? "No automatic continuation" : `${passes}/${LIMIT} automatic continuations`,
			],
		});
		const verification = !check
			? "No supported test/build result recorded"
			: check.exit === 0
				? `:green[${check.kind} passed]`
				: `:red[${check.kind} failed] (exit ${check.exit})`;
		card.addChild(
			cardMarkdown(
				`**Last check:** ${verification}.${stop ? `\n\n**Stopped:** ${stop}` : ""}`,
				theme,
			),
		);
		card.addChild(
			new Text(
				files.length
					? `Edited via tools:\n${files.map((file) => `  ${stripVTControlCharacters(file).replace(/\p{Cc}/gu, " ")}`).join("\n")}`
					: "No file edits recorded via edit/write.",
				1,
				0,
			),
		);
		return card;
	});
	pi.registerCommand("loop", {
		description: "Run one task; continue up to twice if a supported test or build fails",
		handler: async (args, ctx) => {
			if (!args.trim()) return ctx.ui.notify("Usage: /loop <task>", "warning");
			if (!ctx.isIdle())
				return ctx.ui.notify("Wait for the current task before starting /loop.", "warning");
			pi.sendMessage(
				{ customType: TASK, display: true, content: args.trim() },
				{ triggerTurn: true },
			);
		},
	});
	pi.on("before_agent_start", (event, ctx) => {
		if (event.messageType !== "custom" || event.message.customType !== TASK) return;
		loop = { passes: 0, files: new Set(), freshCheck: false, priorFailures: new Set() };
		ctx.ui.setWidget(ID, [`/loop: Up to ${LIMIT} extra attempts if a test/build fails`], {
			placement: "belowEditor",
		});
		return {
			message: {
				customType: ID,
				display: false,
				content:
					"For this task, use a relevant test/build if available. Stop and explain if user input or approval is required. In your final reply summarize what changed and what you actually verified.",
			},
		};
	});
	pi.on("tool_result", (event) => {
		if (loop) trackResult(loop, event);
	});
	pi.on("turn_end", (event) => {
		// Pi does not emit tool_result for calls rejected before execution.
		if (
			loop &&
			event.toolResults.some((result) => result.isError && result.durationMs === undefined)
		) {
			loop.stop ??= "A tool call was rejected before execution.";
		}
	});
	pi.on("ui_prompt_start", () => {
		if (loop) loop.stop = "User input or approval was requested.";
	});
	pi.on("agent_before_settle", (event, ctx) => {
		if (!loop) return;
		if (event.outcome === "error") loop.stop ??= "The agent ended with an error.";
		const check = loop.check;
		if (loop.stop || event.outcome !== "completed" || !event.context.canContinue || !check?.exit)
			return;
		if (!loop.freshCheck) {
			loop.stop = "No new check result after the last continuation.";
			return;
		}
		if (loop.priorFailures.has(check.fingerprint)) {
			loop.stop = "The check produced the same failure again.";
			return;
		}
		if (loop.passes === LIMIT) {
			loop.stop = "Continuation limit reached.";
			return;
		}
		loop.priorFailures.add(check.fingerprint);
		loop.freshCheck = false;
		loop.passes++;
		ctx.ui.setWidget(
			ID,
			[`/loop ${loop.passes}/${LIMIT}: ${check.kind} failed; continuing automatically`],
			{
				placement: "belowEditor",
			},
		);
		return {
			entries: [
				...event.entries,
				{
					type: "custom_message",
					customType: ID,
					display: true,
					content: `Loop ${loop.passes}/${LIMIT}: The last ${check.kind.toLowerCase()} failed (exit ${check.exit}). Inspect its tool result and continue the original task if the failure is actionable and you have a materially different fix. Rerun the relevant check after fixing it. If the same root cause persists without a new fix, or input/approval is needed, stop and report the blocker. Summarize changes and verified results before finishing.`,
				},
			],
			continue: true,
		};
	});
	pi.on("agent_settled", (event, ctx) => {
		if (!loop) return;
		const { passes, files, check, stop } = loop;
		loop = undefined;
		ctx.ui.setWidget(ID, undefined, { placement: "belowEditor" });
		pi.appendEntry<Summary>(ID, {
			passes,
			files: [...files],
			check: check && { kind: check.kind, exit: check.exit },
			stop: event.aborted ? "Cancelled." : stop,
		});
	});
	pi.on("session_start", (_event, ctx) => {
		if (loop) ctx.ui.setWidget(ID, undefined, { placement: "belowEditor" });
		loop = undefined;
	});
}
