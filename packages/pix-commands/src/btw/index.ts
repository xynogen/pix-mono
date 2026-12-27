import { createPoller } from "@xynogen/pix-pretty/live-widget";
import { showTransientMessage } from "@xynogen/pix-pretty/transient-error";
import { Text, type Theme, type TUI } from "@xynogen/pix-pretty/tui";
import { getSessionContextUsage } from "@xynogen/pix-pretty/widget-format";
import { collapseDelayMs } from "@xynogen/pix-runtime/collapse";
import { getErrorMessage } from "@xynogen/pix-runtime/errors";
import type {
	AgentSession,
	ExtensionAPI,
	ExtensionCommandContext,
} from "@xynogen/pix-runtime/host";
import { hostSupports } from "@xynogen/pix-runtime/platform";
import { type BtwMessageDetails, registerBtwRenderer } from "./render.ts";
import { BTW_CTX_TURNS, buildContextPreamble, runBtw, snapshotMainSettings } from "./session.ts";
import { type BtwWidgetJob, hasVisibleJobs, renderBtwWidget } from "./widget.ts";

const STATUS_KEY = "pix-btw";
const WIDGET_KEY = "pix-btw-live";

interface BtwJob {
	id: number;
	question: string;
	model: string;
	startedAt: number;
	completedAt?: number;
	status: "running" | "completed" | "error" | "stopped";
	text: string;
	activeTools: Set<string>;
	toolUses: number;
	turnCount: number;
	outputTokens: number;
	/** Final context usage, captured before the session is disposed on publish. */
	contextUsage: import("@xynogen/pix-pretty/widget-format").ContextUsageLike | null;
	session?: AgentSession;
	error?: string;
}

/** Project a live job into the widget's render shape. */
function toWidgetJob(job: BtwJob): BtwWidgetJob {
	return {
		id: job.id,
		model: job.model,
		status: job.status,
		startedAt: job.startedAt,
		completedAt: job.completedAt,
		activeTools: [...job.activeTools],
		text: job.text,
		toolUses: job.toolUses,
		turnCount: job.turnCount,
		outputTokens: job.outputTokens,
		contextUsage: getSessionContextUsage(job.session) ?? job.contextUsage,
		error: job.error,
	};
}

export function shortModelName(model: { name?: string; id: string }): string {
	return model.name?.trim() || model.id;
}

export function registerBtw(pi: ExtensionAPI): void {
	// The answer is a TUI-only entry: an RPC client would pay for a reply nobody sees.
	if (!hostSupports({ terminal: true })) return;
	registerBtwRenderer(pi);

	const jobs = new Map<number, BtwJob>();
	let nextId = 1;
	let latestUi: ExtensionCommandContext["ui"] | undefined;
	let active = true;

	let frame = 0;
	// 80ms cadence advances the spinner and refreshes elapsed/linger.
	const poller = createPoller(() => {
		frame++;
		updateUi();
	}, 80);

	const updateUi = () => {
		if (!active || !latestUi) return;
		const now = Date.now();
		const allJobs = [...jobs.values()];
		const baseMs = collapseDelayMs();
		// Drop finished jobs once their card has been published and the widget
		// row has lingered; otherwise a long session grows the map without bound.
		for (const [id, job] of jobs) {
			if (job.status !== "running" && job.completedAt && now - job.completedAt > baseMs * 2) {
				jobs.delete(id);
			}
		}
		if (!hasVisibleJobs(allJobs.map(toWidgetJob), now, baseMs)) {
			latestUi.setStatus(STATUS_KEY, undefined);
			latestUi.setWidget(WIDGET_KEY, undefined);
			poller.stop();
			return;
		}
		const runningCount = allJobs.filter((job) => job.status === "running").length;
		latestUi.setStatus(STATUS_KEY, runningCount > 0 ? `BTW ${runningCount}` : undefined);
		latestUi.setWidget(
			WIDGET_KEY,
			(tui: TUI, theme: Theme) => {
				const text = new Text("", 0, 0);
				return {
					render: (width: number) => {
						const w = width || tui.terminal.columns;
						const widgetJobs = [...jobs.values()].map(toWidgetJob);
						text.setText(
							renderBtwWidget(widgetJobs, theme, frame, Date.now(), w, collapseDelayMs()).join(
								"\n",
							),
						);
						return text.render(w);
					},
					invalidate: () => text.invalidate(),
				};
			},
			{ placement: "aboveEditor" },
		);
		// When only finished jobs remain, they drop once their linger window closes.
		poller.start();
	};

	const publish = (job: BtwJob, details: BtwMessageDetails) => {
		job.session?.dispose();
		job.session = undefined;
		// The side session may finish while the main extension runtime is being
		// replaced. Never touch the captured pi/UI after shutdown begins.
		if (!active) return;
		updateUi();
		// A display-only CustomEntry never enters the main agent's LLM context and
		// never steers the running turn, so the card lands the instant the side
		// question finishes — even while the main agent is still streaming. This is
		// the whole point of /btw: an immediate aside, not a deferred bottom-of-log
		// note that only appears once the main turn goes idle.
		pi.appendEntry<BtwMessageDetails>("pix-btw-answer", details);
	};

	pi.registerCommand("btw", {
		description: "Ask a side question with recent context, without interrupting the main agent",
		handler: async (rawArgs, ctx) => {
			latestUi = ctx.ui;

			// The last N main-session turns go in as read-only text by default. An aside
			// with no context cannot answer "what we just did". --no-ctx opts out.
			// ponytail: text preamble, not a full fork, so the cost stays bounded at N turns.
			const tokens = rawArgs.trim().split(/\s+/).filter(Boolean);
			const withCtx = !tokens.includes("--no-ctx");
			const question = tokens.filter((t) => t !== "--no-ctx" && t !== "--ctx").join(" ");

			if (!question) {
				ctx.ui.notify(
					[
						"/btw [--no-ctx] <question>",
						`Ask a side question. The aside sees the last ${BTW_CTX_TURNS} main-session turns as read-only context.`,
						"  --no-ctx  run fully isolated (sees no main conversation)",
					].join("\n"),
					"info",
				);
				return;
			}

			const contextPreamble = withCtx
				? buildContextPreamble(ctx.sessionManager.buildContextEntries())
				: undefined;

			let snapshot: ReturnType<typeof snapshotMainSettings>;
			try {
				snapshot = snapshotMainSettings(ctx, pi.getThinkingLevel(), pi.getActiveTools());
			} catch (error) {
				ctx.ui.notify(getErrorMessage(error), "error");
				return;
			}

			const id = nextId++;
			const job: BtwJob = {
				id,
				question,
				model: shortModelName(snapshot.model),
				startedAt: Date.now(),
				status: "running",
				text: "",
				activeTools: new Set(),
				toolUses: 0,
				turnCount: 0,
				outputTokens: 0,
				contextUsage: null,
			};
			jobs.set(id, job);
			updateUi();
			showTransientMessage(
				ctx.ui,
				`BTW #${id} started — the main agent will keep running.`,
				"info",
			);

			void runBtw({
				question,
				snapshot,
				ctx,
				contextPreamble,
				onSession: (session) => {
					job.session = session;
				},
				onTextDelta: (_delta, fullText) => {
					job.text = fullText;
				},
				onToolStart: (name) => {
					job.activeTools.add(name);
				},
				onToolEnd: (name) => {
					job.activeTools.delete(name);
					job.toolUses++;
				},
				onTurnEnd: (turnCount) => {
					job.turnCount = turnCount;
				},
				onOutputTokens: (output) => {
					job.outputTokens += output;
					job.contextUsage = getSessionContextUsage(job.session) ?? job.contextUsage;
				},
			})
				// .then(ok, err), not .then().catch(): a throw inside the success
				// handler (e.g. appendEntry on a stale runtime) must not re-publish
				// the same job as an error.
				.then(
					({ text, thinking, session }) => {
						job.status = "completed";
						job.completedAt = Date.now();
						job.text = text;
						job.session = session;
						job.contextUsage = getSessionContextUsage(session) ?? job.contextUsage;
						publish(job, {
							question,
							answer: text || "No answer returned.",
							thinking,
							model: job.model,
							thinkingLevel: snapshot.thinkingLevel,
							durationMs: Date.now() - job.startedAt,
							toolUses: job.toolUses,
						});
					},
					(error) => {
						job.status = "error";
						job.completedAt = Date.now();
						job.error = getErrorMessage(error);
						publish(job, {
							question,
							answer: "",
							thinking: "",
							model: job.model,
							thinkingLevel: snapshot.thinkingLevel,
							durationMs: Date.now() - job.startedAt,
							toolUses: job.toolUses,
							error: job.error,
						});
					},
				)
				.catch(() => {
					// publish() failed after a shutdown/reload race; nothing left to report to.
				});
		},
	});

	pi.on("session_start", (_event, ctx) => {
		if (!active) return;
		latestUi = ctx.ui;
		updateUi();
	});

	pi.on("session_shutdown", () => {
		// Set this before clearing timers: already-queued callbacks and late BTW
		// completions must become no-ops before Pi invalidates this runtime.
		active = false;
		poller.stop();
		latestUi?.setStatus(STATUS_KEY, undefined);
		latestUi?.setWidget(WIDGET_KEY, undefined);
		for (const job of jobs.values()) {
			if (job.status === "running") {
				job.status = "stopped";
				job.session?.abort().catch(() => {});
			}
			job.session?.dispose();
		}
		jobs.clear();
	});
}
