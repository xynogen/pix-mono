import { bodyText, frameToolResult } from "@xynogen/pix-pretty/frame";
import { createOverlayLifecycle } from "@xynogen/pix-pretty/overlay-lifecycle";
import {
	dotJoin,
	hideCollapsedToolCall,
	renderRow,
	renderTitle,
} from "@xynogen/pix-pretty/render-row";
import { getTextContent } from "@xynogen/pix-pretty/result";
import { pluralize } from "@xynogen/pix-pretty/text";
import { Text } from "@xynogen/pix-pretty/tui";
import { withUserPrompt } from "@xynogen/pix-pretty/user-prompt";
import { onAbort } from "@xynogen/pix-runtime/abort";
import { type CollapseState, tickCollapse } from "@xynogen/pix-runtime/collapse";
import type { ExtensionAPI } from "@xynogen/pix-runtime/host";
import { once } from "@xynogen/pix-runtime/once";
import { hasTerminal, hostSupports } from "@xynogen/pix-runtime/platform";
import { prepareAskArguments } from "./args.ts";
import { buildResponseText } from "./helpers.ts";
import { createHideToggle } from "./hide-toggle.ts";
import { AskQuestionnaire } from "./questionnaire.ts";
import type { Params } from "./schema.ts";
import { MAX_OPTIONS, MAX_QUESTIONS, MIN_OPTIONS, ParamsSchema } from "./schema.ts";
import type { QuestionAnswer, QuestionnaireResult } from "./types.ts";

// ── Re-exports (consumed by tests and single-select-layout) ───────────

export {
	buildResponseText,
	formatAnswerScalar,
	hasAnyPreview,
	sentinelsFor,
} from "./helpers.ts";
export type { OptionData, QuestionData } from "./schema.ts";
export type {
	AnswerKind,
	QuestionAnswer,
	QuestionnaireResult,
} from "./types.ts";

// ── Tool variants ──────────────────────────────────────────────────────

const NO_STACK =
	"Do not stack multiple ask_user calls back-to-back — group all clarifying questions into one invocation.";

const TUI_VARIANT = {
	description: `Ask the user up to ${MAX_QUESTIONS} structured questions (${MIN_OPTIONS}-${MAX_OPTIONS} options each) when requirements are ambiguous.`,
	promptSnippet: `Ask the user up to ${MAX_QUESTIONS} structured questions (${MIN_OPTIONS}-${MAX_OPTIONS} options each) when requirements are ambiguous`,
	promptGuidelines: [
		NO_STACK,
		"When the user must pick, ask with ask_user instead of a text list: single-select for one answer, multiSelect for several, preview for side-by-side comparison. Skip it when the user asks for a written list or the options are informational only.",
		"When the user picks which items to act on (files, containers, branches, targets), use multiSelect with one option per item. Never pre-bundle combinations such as 'All', 'Only X' or 'Only the stopped ones' as single-select options.",
	],
	parameters: ParamsSchema,
	prepareArguments: (input: unknown) => prepareAskArguments(input),
};

// ── Tool registration ──────────────────────────────────────────────────

export default function registerAsk(pi: ExtensionAPI): void {
	// The questionnaire is a terminal overlay, so RPC clients do not get the tool.
	if (!hostSupports({ terminal: true })) return;
	once(pi, "pix-ask", () => {
		registerAskTool(pi);
	});
}

function registerAskTool(pi: ExtensionAPI): void {
	pi.registerTool({
		name: "ask_user",
		label: "Ask",
		renderShell: "self",
		...TUI_VARIANT,
		executionMode: "sequential",

		async execute(_toolCallId, params, signal, _onUpdate, ctx) {
			if (signal?.aborted) {
				return {
					content: [{ type: "text", text: "Cancelled" }],
					details: { answers: [], cancelled: true },
				};
			}

			// SAFETY: ParamsSchema validates tool input before execute receives it.
			const typed = params as unknown as Params;

			if (!Array.isArray(typed.questions) || typed.questions.length === 0) {
				return {
					content: [{ type: "text", text: "At least one question is required." }],
					isError: true,
					details: { answers: [], cancelled: true },
				};
			}

			if (!hasTerminal(ctx) || !ctx.hasUI) {
				return {
					content: [{ type: "text", text: "ask_user needs the Pi terminal. Ask in chat instead." }],
					isError: true,
					details: { answers: [], cancelled: true },
				};
			}

			const result = await (async () => {
				const lifecycle = createOverlayLifecycle<QuestionnaireResult | null>();
				lifecycle.onCleanup(
					onAbort(signal, () => lifecycle.finish({ answers: [], cancelled: true })),
				);
				const toggle = createHideToggle(ctx.ui);
				lifecycle.onCleanup(toggle.dispose);
				try {
					return await withUserPrompt(
						{ kind: "question", message: "Waiting for user answer" },
						(options) =>
							ctx.ui.custom<QuestionnaireResult | null>(
								(tui, theme, keybindings, done) => {
									lifecycle.bind(done);
									if (lifecycle.closed) return new Text("", 0, 0);
									return new AskQuestionnaire(typed, tui, theme, keybindings, lifecycle.finish);
								},
								{ ...options, onHandle: toggle.onHandle },
							),
						{ events: pi.events, source: "ask_user" },
					);
				} finally {
					lifecycle.dispose();
				}
			})();

			// Preserve any answers filled before the user closed the modal. cancel()
			// in the questionnaire already passes the partial set; only a truly empty
			// result counts as a full decline.
			if (!result || (result.cancelled && !result.answers.length)) {
				return {
					content: [{ type: "text", text: "User cancelled the questionnaire" }],
					details: result ?? { answers: [], cancelled: true },
				};
			}

			const text = buildResponseText(result.answers, typed.questions);
			return { content: [{ type: "text", text }], details: result };
		},

		renderCall(args, theme, renderCtx) {
			const text =
				renderCtx?.lastComponent instanceof Text ? renderCtx.lastComponent : new Text("", 0, 0);
			if (
				renderCtx &&
				hideCollapsedToolCall(renderCtx.state as CollapseState, renderCtx.expanded, (value) =>
					text.setText(value),
				)
			)
				return text;
			const questions = Array.isArray(args.questions) ? args.questions : [];
			const count = questions.length;
			const firstQ = questions[0]?.question ?? "";
			const head = `${renderTitle(theme, "ask_user", renderCtx)} ${theme.fg("dim", firstQ)}`;
			text.setText(
				dotJoin([head, theme.fg("muted", pluralize(count, "question"))], (s) =>
					theme.fg("muted", s),
				),
			);
			return text;
		},

		renderResult(result, options, theme, renderCtx) {
			const text =
				renderCtx?.lastComponent instanceof Text ? renderCtx.lastComponent : new Text("", 0, 0);
			const details = result.details as
				| { answers?: QuestionAnswer[]; cancelled?: boolean }
				| undefined;
			if (options.isPartial) {
				text.setText(bodyText(theme.fg("muted", "Waiting for user input…"), theme));
				return text;
			}
			if (renderCtx.isError) {
				const error = getTextContent(result);
				if (
					tickCollapse(
						"ask_user",
						renderCtx.state as CollapseState,
						renderCtx.invalidate,
						options.expanded,
					)
				) {
					text.setText(
						renderRow(theme, "ask_user", error.split("\n")[0] || "Error", "failed", "error"),
					);
					return text;
				}
				text.setText(bodyText(theme.fg("error", error || "Error"), theme));
				return frameToolResult(text, theme, true);
			}
			if (!details?.answers?.length) {
				// Cancellation is a warning outcome, not success — shared row keeps the
				// tool identity and a text label (never color alone) for accessibility.
				text.setText(renderRow(theme, "ask_user", "", "cancelled", "warning"));
				return text;
			}
			const values = details.answers.map((a) =>
				a.kind === "multi" ? (a.selected ?? []).join(", ") : (a.answer ?? ""),
			);
			const collapsed =
				!!renderCtx &&
				tickCollapse(
					"ask_user",
					renderCtx.state as CollapseState,
					renderCtx.invalidate,
					renderCtx.expanded,
				);
			if (collapsed) {
				text.setText(
					renderRow(
						theme,
						"ask_user",
						values.join(", "),
						pluralize(details.answers.length, "answer"),
					),
				);
				return text;
			}
			const lines = details.answers.map(
				(a, i) =>
					`${theme.fg("muted", `${a.questionIndex + 1}:`)} ${theme.fg("success", values[i] ?? "")}`,
			);
			text.setText(bodyText(lines.join("\n"), theme));
			return frameToolResult(text, theme, false);
		},
	});
}
