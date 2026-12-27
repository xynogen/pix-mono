import { stripVTControlCharacters } from "node:util";
import { cardMarkdown, commandCard } from "@xynogen/pix-pretty/command-card";
import { rule } from "@xynogen/pix-pretty/frame";
import { icon } from "@xynogen/pix-pretty/icon-catalog";
import { clickToggle, padIcon, widgetTitle } from "@xynogen/pix-pretty/render-row";
import { getTextContent } from "@xynogen/pix-pretty/result";
import { fadeLine, fadePaint } from "@xynogen/pix-pretty/text";
import { Text, type Theme } from "@xynogen/pix-pretty/tui";
import type { ExtensionAPI, ExtensionContext, ToolResultEvent } from "@xynogen/pix-runtime/host";

const ID = "pix-loop";
const TASK = "pix-loop-task";
const LIMIT = 2;

type Check = { kind: "Test" | "Build"; exit: number };
/** The model's own verdict, from the `::loop[...]` directive that ends its reply. */
type Directive = "done" | "blocked" | "continue";
type Loop = {
	passes: number;
	files: Set<string>;
	check?: Check;
	directive?: Directive;
	/** Text after a `::loop[blocked]` directive. */
	note: string;
	stop?: string;
	/** Why the loop ended; drives the card's status. */
	ended?: Ended;
};

type Ended = "done" | "blocked" | "limit" | "stopped";

type AssistantMessage = {
	role?: string;
	content?: string | ReadonlyArray<{ type?: string; text?: string }>;
};

const DIRECTIVE = /^[ \t]*::loop\[(done|blocked|continue)\](.*)$/im;

/** Read the `::loop[...]` directive that ends an assistant reply. */
function parseDirective(text: string): { directive?: Directive; note: string } {
	const match = DIRECTIVE.exec(text);
	const found = match?.[1]?.toLowerCase();
	return {
		directive: found === "done" || found === "blocked" || found === "continue" ? found : undefined,
		note: match?.[2]?.trim().replace(/\s+/g, " ") ?? "",
	};
}

/** Text blocks of an assistant message, joined. */
function replyText(message: AssistantMessage | undefined): string {
	const content = message?.content;
	if (typeof content === "string") return content;
	if (!Array.isArray(content)) return "";
	return content
		.filter((block) => block.type === "text" && typeof block.text === "string")
		.map((block) => block.text)
		.join("\n");
}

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
	return { kind, exit };
}

function trackResult(loop: Loop, event: ToolResultEvent): void {
	if (!event.isError && (event.toolName === "edit" || event.toolName === "write")) {
		if (typeof event.input.path === "string") loop.files.add(event.input.path);
	}
	const check = shellCheck(event);
	if (check) {
		loop.check = check;
	} else if (
		event.isError &&
		/\b(?:blocked|denied|approval required)\b/i.test(getTextContent(event))
	) {
		loop.stop = "A tool call was blocked or denied.";
		loop.ended = "stopped";
	}
}

type Summary = {
	passes: number;
	files: string[];
	check?: Pick<Check, "kind" | "exit">;
	stop?: string;
	ended?: Ended;
};

/** Record why the loop ended; the card's status follows it. */
function setStop(loop: Loop, stop: string, ended: Ended = "stopped"): void {
	loop.stop = stop;
	loop.ended = ended;
}

function setLoopWidget(ui: ExtensionContext["ui"], status: string | undefined): void {
	ui.setWidget(
		ID,
		status === undefined
			? undefined
			: (_tui, theme: Theme) => ({
					render: (width: number) =>
						width < 1
							? []
							: [
									rule(width, (glyphs) => theme.fg("borderMuted", glyphs)),
									fadeLine(
										widgetTitle(theme, icon("mode.loop"), "Loop") + theme.fg("dim", status),
										width,
										fadePaint(theme),
									),
								],
					invalidate() {},
				}),
		{ placement: "aboveEditor" },
	);
}

export default function registerLoop(pi: ExtensionAPI): void {
	let loop: Loop | undefined;
	// One straight row like bash/agent rows; click or expand shows the full message.
	for (const type of [TASK, ID])
		pi.registerMessageRenderer(type, (message, { expanded }, theme) => {
			const text = typeof message.content === "string" ? message.content : "";
			const head = `${theme.fg("accent", padIcon(icon("mode.loop")))} ${theme.fg("toolTitle", theme.bold("loop"))}`;
			return clickToggle(expanded, (open) =>
				open
					? new Text(`${head}\n${theme.fg("dim", text)}`, 0, 0)
					: {
							render: (width: number) => [
								fadeLine(
									`${head} ${theme.fg("dim", text.replace(/\s+/g, " "))}`,
									width,
									fadePaint(theme),
								),
							],
							invalidate() {},
						},
			);
		});
	pi.registerEntryRenderer<Summary>(ID, ({ data }, _options, theme) => {
		if (!data) return;
		const { check, stop, ended, passes, files } = data;
		const card = commandCard(theme, {
			title: "LOOP",
			// Only a blocker, a cap, a stop or a red check is a warning; done is success.
			status: ended === "done" && !check?.exit ? "success" : "warning",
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
				`**Last check:** ${verification}.${stop ? `\n\n**Ended:** ${stop}` : ""}`,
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
		description: `Run one task, then continue up to ${LIMIT} times until the model ends with ::loop[done]`,
		handler: async (args, ctx) => {
			// No summary card outside the TUI, and the SOP there forbids the ::loop marker.
			if (ctx.mode === "rpc") return ctx.ui.notify("/loop needs the Pi terminal.", "warning");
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
		loop = { passes: 0, files: new Set(), note: "" };
		setLoopWidget(ctx.ui, `running · end with ::loop[done] · max ${LIMIT} continuations`);
		return {
			message: {
				customType: ID,
				display: false,
				content:
					"For this task, use a relevant test/build when one is available; many tasks have none. " +
					"End every reply with exactly one directive on its own last line: " +
					"`::loop[done]` when the task is complete and verified, " +
					"`::loop[continue]` when work remains, or " +
					"`::loop[blocked] <reason>` when you need user input or approval. " +
					"Summarize what changed and what you actually verified.",
			},
		};
	});
	// The last assistant reply carries the model's verdict for this boundary.
	pi.on("message_end", (event) => {
		if (!loop || (event as { message?: AssistantMessage }).message?.role !== "assistant") return;
		// SAFETY: message_end always carries the finalized message; only its text is read here.
		const { directive, note } = parseDirective(
			replyText((event as { message?: AssistantMessage }).message),
		);
		loop.directive = directive;
		loop.note = note;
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
		if (event.outcome === "error") setStop(loop, "The agent ended with an error.");
		const { check, directive, note } = loop;
		if (loop.stop) return;
		if (directive === "blocked") {
			setStop(
				loop,
				note ? `The model reported a blocker: ${note}` : "The model reported a blocker.",
				"blocked",
			);
			return;
		}
		// A failed check outranks the model's own verdict.
		const failed =
			check && check.exit !== 0
				? `${check.kind.toLowerCase()} failed (exit ${check.exit})`
				: undefined;
		if (directive === "done" && !failed) {
			setStop(loop, "The model reported the task done.", "done");
			return;
		}
		// Every remaining exit still needs a reason, so the card never ends blank.
		if (event.outcome !== "completed") {
			setStop(loop, "The run did not complete.");
			return;
		}
		if (!event.context.canContinue) {
			setStop(loop, "Pi did not allow a continuation.");
			return;
		}
		if (loop.passes === LIMIT) {
			setStop(loop, "Continuation limit reached.", "limit");
			return;
		}
		loop.passes++;
		// The next reply brings its own verdict.
		loop.directive = undefined;
		loop.note = "";
		const why =
			failed ?? (directive === "continue" ? "the model asked to continue" : "no ::loop[done] yet");
		setLoopWidget(ctx.ui, `${loop.passes}/${LIMIT} · ${why} · continuing`);
		return {
			entries: [
				...event.entries,
				{
					type: "custom_message",
					customType: ID,
					display: true,
					content: `Loop ${loop.passes}/${LIMIT}: continue the original task (${why}). Make progress, verify it, then end with ::loop[done], ::loop[continue], or ::loop[blocked] <reason>.`,
				},
			],
			continue: true,
		};
	});
	pi.on("agent_settled", (event, ctx) => {
		if (!loop) return;
		const { passes, files, check, stop, ended } = loop;
		loop = undefined;
		setLoopWidget(ctx.ui, undefined);
		pi.appendEntry<Summary>(ID, {
			passes,
			files: [...files],
			...(check && { check: { kind: check.kind, exit: check.exit } }),
			stop: event.aborted ? "Cancelled." : stop,
			ended: event.aborted ? "stopped" : ended,
		});
	});
	pi.on("session_start", (_event, ctx) => {
		if (loop) setLoopWidget(ctx.ui, undefined);
		loop = undefined;
	});
}
