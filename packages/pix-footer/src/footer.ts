/**
 * Footer extension — pure-prompt style.
 *
 * Layout:
 *   [MODE] │ ~/cwd (branch *±⇡n⇣n) │ model · thinking [used/total · pct%]        statuses · tokens · TPS │ cpu ⋮ gpu ⋮ ram │ clock
 *   (right block is flush right when it fits; otherwise one joined line)
 *
 * - Branch shown with zsh-style dirty/ahead/behind markers.
 * - TPS and tokens: live during stream, dim together after 4s, clear together after 8s.
 * - Model spec (ctx · cost) sourced from ~/.cache/pi/models-dev.json.
 * - Extension statuses surfaced via footerData.getExtensionStatuses();
 *   "plan" is rendered as the leftmost segment, others in the right-side activity group.
 */

import { resolveModelsDev } from "@xynogen/pix-data";
import type { AssistantMessageEvent } from "@xynogen/pix-data/ai";
import { warnBinaryMissing } from "@xynogen/pix-pretty/tool-status";
import { onConfigChange } from "@xynogen/pix-runtime/config";
import type {
	ExtensionAPI,
	ExtensionContext,
	ReadonlyFooterDataProvider,
} from "@xynogen/pix-runtime/host";
import { runGit } from "@xynogen/pix-runtime/os";
import { readSystemStats } from "@xynogen/pix-runtime/sysstat";
import { computeSessionTotals, computeTps, type GitStatus } from "./lib.ts";
import { type FooterState, renderFooterRow, type Theme } from "./render.ts";

const GIT_POLL_MS = 2_000;
const FOOTER_PAD = 1;

/** Parse `git status`; null outside a repo. `onMissing` gets a BinaryMissingError once git is absent. */
async function getGitStatus(
	cwd: string,
	onMissing?: (err: unknown) => void,
): Promise<GitStatus | null> {
	try {
		const stdout = await runGit(
			["status", "--porcelain=v1", "--branch", "--untracked-files=normal"],
			{ cwd, timeoutMs: 2_000, maxBuffer: 1024 * 1024 },
		);
		if (stdout === null) return null;
		let staged = 0,
			unstaged = 0,
			untracked = 0,
			ahead = 0,
			behind = 0;
		for (const line of stdout.split("\n")) {
			if (!line) continue;
			if (line.startsWith("## ")) {
				const m = line.match(/\[ahead (\d+)(?:, behind (\d+))?\]|\[behind (\d+)\]/);
				if (m) {
					if (m[1]) ahead = parseInt(m[1], 10);
					if (m[2]) behind = parseInt(m[2], 10);
					if (m[3]) behind = parseInt(m[3], 10);
				}
				continue;
			}
			if (line.startsWith("??")) {
				untracked += 1;
				continue;
			}
			const idx = line[0],
				wt = line[1];
			if (idx && idx !== " " && idx !== "?") staged += 1;
			if (wt && wt !== " " && wt !== "?") unstaged += 1;
		}
		return {
			dirty: unstaged + untracked > 0,
			staged,
			untracked,
			unstaged,
			ahead,
			behind,
		};
	} catch (err) {
		onMissing?.(err);
		return null;
	}
}

const clearTimer = (t: ReturnType<typeof setTimeout> | null) => {
	if (t) clearTimeout(t);
};

/** Cached models.dev price lookup, one cache per session. */
function createPriceResolver(ctx: ExtensionContext): NonNullable<FooterState["resolvePrice"]> {
	const prices = new Map<string, ReturnType<typeof resolveModelsDev>>();
	return (provider, id) => {
		const key = `${provider}/${id}`;
		if (!prices.has(key))
			prices.set(key, resolveModelsDev(provider, id, ctx.modelRegistry?.find(provider, id)));
		return prices.get(key);
	};
}

/** Rebuild session totals from the current branch. */
function rebuildTotals(state: FooterState, ctx: ExtensionContext): void {
	state.totals = computeSessionTotals(ctx.sessionManager.getBranch(), state.resolvePrice);
}

/**
 * Stream hooks: live TPS, the token visibility decay and incremental totals.
 * Returns the reset for shutdown and for a replaced session.
 */
function registerStreaming(pi: ExtensionAPI, state: FooterState): () => void {
	let tokensTimer: ReturnType<typeof setTimeout> | null = null;

	// ── TPS tracking ──────────────────────────────────────────────

	interface StreamState {
		start: number;
		output: number;
	}
	const activeStreams = new Map<string, StreamState>();
	let tpsTicker: ReturnType<typeof setInterval> | null = null;

	const recomputeTps = () => {
		let total = 0;
		let earliest = Infinity;
		for (const s of activeStreams.values()) {
			total += s.output;
			if (s.start < earliest) earliest = s.start;
		}
		if (earliest === Infinity) return;
		const rate = computeTps(total, (Date.now() - earliest) / 1000);
		if (rate === null) return;
		const next = `${rate} t/s`;
		if (next !== state.liveTps) {
			state.liveTps = next;
			state.requestRender?.();
		}
	};

	const startTpsTicker = () => {
		if (!tpsTicker) tpsTicker = setInterval(recomputeTps, 100);
	};
	const stopTpsTicker = () => {
		if (tpsTicker) {
			clearInterval(tpsTicker);
			tpsTicker = null;
		}
	};

	// AssistantMessage.id is not in the published d.ts but exists at runtime;
	// upstream type bug, hence the casts in this section.
	pi.on("message_start", async (event) => {
		if (event.message.role !== "assistant") return;
		type RuntimeMsg = typeof event.message & {
			id: string;
			usage?: { output?: number };
		};
		// SAFETY: Assistant messages expose stable runtime id/usage fields missing from published types.
		const msg = event.message as RuntimeMsg;
		if (activeStreams.size === 0) state.liveTps = null;
		activeStreams.set(msg.id, {
			start: Date.now(),
			output: 0,
		});
		startTpsTicker();
		clearTimer(tokensTimer);
		tokensTimer = null;
		if (state.tokensState !== "on") {
			state.tokensState = "on";
			state.requestRender?.();
		}
	});

	pi.on("message_update", async (event) => {
		if (event.message.role !== "assistant") return;
		type RuntimeMsg = typeof event.message & {
			id: string;
			usage?: { output?: number };
		};
		// SAFETY: Assistant messages expose stable runtime id/usage fields missing from published types.
		const msg = event.message as RuntimeMsg;
		const id = msg.id;
		const s = activeStreams.get(id);
		if (!s) return;
		const ame = event.assistantMessageEvent as AssistantMessageEvent & {
			partial?: { usage?: { output?: number } };
		};
		const out = ame.partial?.usage?.output ?? msg.usage?.output ?? 0;
		if (out > s.output) s.output = out;
	});

	pi.on("message_end", async (event) => {
		if (event.message.role !== "assistant") return;
		type RuntimeMsg = typeof event.message & {
			id: string;
			usage?: { output?: number };
		};
		// SAFETY: Assistant messages expose stable runtime id/usage fields missing from published types.
		const msg = event.message as RuntimeMsg;
		const id = msg.id;
		const s = activeStreams.get(id);
		const finalOut = msg.usage?.output ?? 0;
		if (s && finalOut > s.output) s.output = finalOut;
		recomputeTps();
		activeStreams.delete(id);
		if (activeStreams.size === 0) stopTpsTicker();
		if (typeof event.message.usage?.input === "number") {
			const delta = computeSessionTotals(
				[{ type: "message", message: event.message }],
				state.resolvePrice,
			);
			state.totals.input += delta.input;
			state.totals.output += delta.output;
			state.totals.cacheRead += delta.cacheRead;
			state.totals.cost += delta.cost;
			state.totals.billed &&= delta.billed;
			state.requestRender?.();
		}
	});

	const scheduleTokensDecay = () => {
		clearTimer(tokensTimer);
		tokensTimer = setTimeout(() => {
			state.tokensState = "dim";
			state.requestRender?.();
			tokensTimer = setTimeout(() => {
				state.tokensState = "off";
				state.liveTps = null;
				tokensTimer = null;
				state.requestRender?.();
			}, 4_000);
		}, 4_000);
	};

	pi.on("agent_end", (_event, ctx) => {
		stopTpsTicker();
		activeStreams.clear();
		// Rebuild from the branch: extensions get no event for `appendUsage` entries (sub-agent spend).
		rebuildTotals(state, ctx);
		scheduleTokensDecay();
	});

	return () => {
		clearTimer(tokensTimer);
		tokensTimer = null;
		stopTpsTicker();
		activeStreams.clear();
		state.liveTps = null;
		state.tokensState = "off";
	};
}

/** Git status plus the 2s tick that also refreshes host stats and the clock. */
function createPoller(state: FooterState) {
	let gitTimer: ReturnType<typeof setInterval> | null = null;
	let currentCwd = "";
	let systemPending = false;
	let nextSystemPoll = 0;
	const sampleSystem = () => {
		if (systemPending || Date.now() < nextSystemPoll) return;
		systemPending = true;
		nextSystemPoll = Date.now() + 5_000;
		void readSystemStats()
			.then((stats) => {
				state.sysStats = stats;
				state.requestRender?.();
			})
			.catch(() => {
				state.sysStats = {};
			})
			.finally(() => {
				systemPending = false;
			});
	};

	let warnUi: Parameters<typeof warnBinaryMissing>[0];
	const refreshGit = async (cwd: string) => {
		const next = await getGitStatus(cwd, (err) => warnBinaryMissing(warnUi, err));
		const changed = JSON.stringify(next) !== JSON.stringify(state.gitStatus);
		state.gitStatus = next;
		if (changed) state.requestRender?.();
	};

	return {
		refreshGit,
		start(cwd: string, ui: typeof warnUi) {
			currentCwd = cwd;
			warnUi = ui;
			void refreshGit(currentCwd);
			if (gitTimer) clearInterval(gitTimer);
			sampleSystem();
			gitTimer = setInterval(() => {
				// ponytail: currentCwd avoids capturing stale ctx after session replacement
				if (currentCwd) void refreshGit(currentCwd);
				// Same 2s tick refreshes host stats and the clock.
				sampleSystem();
				state.requestRender?.();
			}, GIT_POLL_MS);
		},
		stop() {
			if (gitTimer) {
				clearInterval(gitTimer);
				gitTimer = null;
			}
		},
	};
}

export default function (pi: ExtensionAPI) {
	const state: FooterState = {
		liveTps: null,
		tokensState: "off",
		totals: computeSessionTotals([]),
		gitStatus: null,
		sysStats: {},
		requestRender: null,
	};
	const resetStreaming = registerStreaming(pi, state);
	const poller = createPoller(state);

	pi.on("tool_execution_end", async (_event, ctx) => {
		await poller.refreshGit(ctx.cwd);
	});

	// ── Footer registration ──────────────────────────────────────

	pi.on("session_tree", (_event, ctx) => {
		rebuildTotals(state, ctx);
		state.requestRender?.();
	});

	pi.on("session_start", (_event, ctx) => {
		resetStreaming();
		state.resolvePrice = createPriceResolver(ctx);
		rebuildTotals(state, ctx);
		poller.start(ctx.cwd, ctx.ui);

		ctx.ui.setFooter((tui, theme: Theme, footerData: ReadonlyFooterDataProvider) => {
			state.requestRender = () => tui.requestRender();
			const unsubConfig = onConfigChange(() => tui.requestRender(), { paths: ["pretty.footer.*"] });
			const unsub = footerData.onBranchChange(() => {
				void poller.refreshGit(ctx.cwd);
				tui.requestRender();
			});

			return {
				dispose() {
					unsub();
					unsubConfig();
					state.requestRender = null;
				},
				invalidate() {},
				render(width: number): readonly string[] {
					// One column of breathing room against the terminal edge on both sides.
					const pad = " ".repeat(FOOTER_PAD);
					const view = { state, pi, ctx, theme, footerData };
					return renderFooterRow(Math.max(0, width - 2 * FOOTER_PAD), view).map(
						(line) => pad + line + pad,
					);
				},
			};
		});
	});

	pi.on("session_shutdown", () => {
		poller.stop();
		resetStreaming();
	});
}
