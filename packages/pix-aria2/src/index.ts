/**
 * pix-aria2 — fast, resumable downloads through an auto-managed aria2 daemon.
 *
 * Why aria2: segmented multi-connection speed, control-file resume, and built-in
 * retry live in the aria2c process. We spawn a private loopback RPC daemon on
 * first use (see daemon.ts) and drive it over maria2. The model gets short LFID
 * job handles (`dl-swift-otter-42`) instead of raw 16-hex aria2 GIDs — cheaper
 * tokens, typo-proof for pause/resume/rm.
 *
 * POC scope: add / list / pause / resume / rm, with a live progress widget while
 * any download is active. No torrents-specific surface, no config section, no
 * shared-daemon reuse yet — those are the named next steps.
 */

import { bodyRows, frameToolResult, indented, moreText } from "@xynogen/pix-pretty/frame";
import { notifyRpc } from "@xynogen/pix-pretty/host-ui";
import { createPoller } from "@xynogen/pix-pretty/live-widget";
import { renderCall, renderDimPreview, renderRow } from "@xynogen/pix-pretty/render-row";
import { makeActionResult } from "@xynogen/pix-pretty/result";
import { pluralize } from "@xynogen/pix-pretty/text";
import { reportToolStatus } from "@xynogen/pix-pretty/tool-status";
import { abortable } from "@xynogen/pix-runtime/abort";
import { type CollapseState, collapseDelayMs, tickCollapse } from "@xynogen/pix-runtime/collapse";
import type { ExtensionAPI, ExtensionContext } from "@xynogen/pix-runtime/host";
import { uniqueLfid } from "@xynogen/pix-runtime/lfid";
import { once } from "@xynogen/pix-runtime/once";
import { isRpcClient } from "@xynogen/pix-runtime/platform";
import { aria2 } from "maria2/dist/index.js";
import { Type } from "typebox";
import { Aria2MissingError, type DaemonHandle, startDaemon } from "./daemon.ts";
import { reportFinished } from "./finished.ts";
import { type DlStatus, downloadName, fraction, outName, progressLine } from "./format.ts";
import { renderDownloadWidget } from "./widget.ts";

const WIDGET_KEY = "pix-aria2:progress";
const POLL_MS = 1000;

/** Lazy per-session daemon + LFID↔GID map + progress polling. One instance per extension load. */
class DownloadManager {
	private daemon: DaemonHandle | undefined;
	private starting: Promise<DaemonHandle> | undefined;
	private readonly gidByHandle = new Map<string, string>();
	private readonly handleByGid = new Map<string, string>();
	private readonly poller = createPoller(() => void this.tick(), POLL_MS);
	private ui: ExtensionContext["ui"] | undefined;
	private readonly completed = new Map<string, { status: DlStatus; at: number }>();

	private mode: ExtensionContext["mode"] | undefined;
	/** RPC only: gids whose end the client was not told about yet. */
	private readonly unreported = new Set<string>();

	/** Keep the session-stable UI context; per-turn contexts expire after the turn. */
	setUI(ctx: ExtensionContext): void {
		this.ui = ctx.ui;
		this.mode = ctx.mode;
	}

	/** Report the end of this download in an RPC client, which has no widget. */
	watch(gid: string): void {
		if (isRpcClient({ mode: this.mode })) this.unreported.add(gid);
	}

	/** Start (or reuse) the daemon. Serialized so concurrent adds share one process. */
	async connect(ctx: ExtensionContext): Promise<DaemonHandle> {
		this.ui ??= ctx.ui;
		this.mode ??= ctx.mode;
		if (this.daemon) return this.daemon;
		if (!this.starting) {
			this.starting = startDaemon({ dir: ctx.cwd, onStatus: reportToolStatus(this.ui) }).then(
				(d) => {
					this.daemon = d;
					// A crashed daemon must not stay cached: the next call respawns it.
					d.proc.once("exit", () => {
						if (this.daemon !== d) return;
						this.daemon = undefined;
						this.unreported.clear();
					});
					return d;
				},
			);
		}
		try {
			return await this.starting;
		} finally {
			this.starting = undefined;
		}
	}

	/** Map a fresh LFID to a GID and remember both directions. */
	track(gid: string): string {
		const handle = uniqueLfid((h) => this.gidByHandle.has(h), { prefix: "dl" });
		this.gidByHandle.set(handle, gid);
		this.handleByGid.set(gid, handle);
		return handle;
	}

	resolveGid(handle: string): string | undefined {
		return this.gidByHandle.get(handle);
	}

	handleFor(gid: string): string {
		return this.handleByGid.get(gid) ?? this.track(gid);
	}

	/** Poll active downloads and paint the widget while anything is running. */
	startPolling(): void {
		this.poller.start();
	}

	private async tick(): Promise<void> {
		if (!this.daemon || !this.ui) return;
		let active: DlStatus[];
		try {
			active = await aria2.tellActive(this.daemon.conn);
		} catch {
			return; // daemon hiccup; try again next tick
		}
		const { conn } = this.daemon;
		await reportFinished(
			this.unreported,
			active,
			async (gid) => (await aria2.tellStatus(conn, gid)) as DlStatus,
			(message, type) => notifyRpc({ mode: this.mode, ui: this.ui }, message, type),
		);
		const now = Date.now();
		const running = active.filter((status) => {
			const total = Number(status.totalLength);
			const complete =
				status.status === "complete" || (total > 0 && Number(status.completedLength) >= total);
			if (!complete) {
				this.completed.delete(status.gid);
				return true;
			}
			if (!this.completed.has(status.gid)) this.completed.set(status.gid, { status, at: now });
			return false;
		});
		for (const [gid, completed] of this.completed) {
			if (now - completed.at >= collapseDelayMs()) this.completed.delete(gid);
		}
		const visible = [
			...running,
			...[...this.completed.values()]
				.filter((completed) => now - completed.at < collapseDelayMs())
				.map((completed) => completed.status),
		];
		if (visible.length === 0) {
			this.ui.setWidget(WIDGET_KEY, undefined);
			// A queued download is not active yet, but its end still needs a report.
			if (this.unreported.size === 0) this.poller.stop();
			return;
		}
		this.ui.setWidget(
			WIDGET_KEY,
			(_tui, theme) => ({
				render: (width: number) =>
					renderDownloadWidget(visible, width, theme, (gid) => this.handleFor(gid)),
				invalidate() {},
			}),
			{ placement: "aboveEditor" },
		);
	}

	async shutdown(): Promise<void> {
		this.poller.stop();
		this.ui?.setWidget(WIDGET_KEY, undefined);
		this.completed.clear();
		this.unreported.clear();
		// A start still in flight would assign its daemon after us and orphan aria2c.
		await this.starting?.catch(() => {});
		await this.daemon?.shutdown();
		this.daemon = undefined;
	}
}

const ActionSchema = Type.Enum(["add", "list", "pause", "resume", "rm"] as const, {
	type: "string",
});

interface DlResultDetails {
	_type: "downloadResult";
	action: string;
	ok: boolean;
	lines: string[];
	error?: string;
	handle?: string;
	url?: string;
	dir?: string;
	downloads?: { handle: string; status: DlStatus }[];
}

function ok(action: string, ...lines: string[]): DlResultDetails {
	return { _type: "downloadResult", action, ok: true, lines };
}

function fail(action: string, error: string): DlResultDetails {
	return { _type: "downloadResult", action, ok: false, lines: [], error };
}

function errMessage(err: unknown): string {
	if (err instanceof Aria2MissingError) return err.message;
	if (err instanceof Error) return err.message;
	return String(err);
}

async function handleAdd(
	mgr: DownloadManager,
	daemon: DaemonHandle,
	p: { url?: string; dir?: string },
): Promise<DlResultDetails> {
	if (!p.url) return fail("add", "add requires a url");
	const out = outName(p.url);
	const opts = p.dir || out ? { ...(p.dir && { dir: p.dir }), ...(out && { out }) } : undefined;
	const gid = (await aria2.addUri(daemon.conn, [p.url], opts)) as string;
	const handle = mgr.track(gid);
	mgr.watch(gid);
	mgr.startPolling();
	return { ...ok("add", `${handle} queued — ${p.url}`), handle, url: p.url, dir: p.dir };
}

async function handleList(mgr: DownloadManager, daemon: DaemonHandle): Promise<DlResultDetails> {
	const active = await aria2.tellActive(daemon.conn);
	const downloads = active.map((status) => ({ handle: mgr.handleFor(status.gid), status }));
	return {
		...ok(
			"list",
			...(downloads.length
				? downloads.map(({ handle, status }) => progressLine(handle, status))
				: ["no active downloads"]),
		),
		downloads,
	};
}

async function handleGidOp(
	mgr: DownloadManager,
	daemon: DaemonHandle,
	action: "pause" | "resume" | "rm",
	handle: string | undefined,
): Promise<DlResultDetails> {
	if (!handle) return fail(action, `${action} requires a handle`);
	const gid = mgr.resolveGid(handle);
	if (!gid) return fail(action, `unknown handle ${handle}`);
	if (action === "pause") await aria2.pause(daemon.conn, gid);
	else if (action === "resume") {
		await aria2.unpause(daemon.conn, gid);
		mgr.watch(gid);
		mgr.startPolling();
	} else await aria2.remove(daemon.conn, gid);
	return { ...ok(action, `${handle} ${action === "rm" ? "removed" : `${action}d`}`), handle };
}

export default function registerDownload(pi: ExtensionAPI): void {
	once(pi, "pix-aria2", () => register(pi));
}

function register(pi: ExtensionAPI): void {
	const mgr = new DownloadManager();

	pi.on("session_start", (_event, ctx) => {
		mgr.setUI(ctx);
	});

	pi.on("session_shutdown", async () => {
		await mgr.shutdown();
	});

	pi.registerTool({
		name: "download",
		...({ exposure: "deferred" } as const),
		label: "Download",
		renderShell: "self",
		description:
			"Fast, resumable file downloads via an auto-managed aria2 daemon. Actions: add <url> (returns a dl-* handle), list (active downloads + progress), pause/resume/rm <handle>. Multi-connection and resumable by default; a progress widget shows active transfers in the Pi terminal only.",
		promptSnippet: "Download files fast and resumably via aria2 (add/list/pause/resume/rm)",
		parameters: Type.Object({
			action: ActionSchema,
			url: Type.Optional(
				Type.String({ description: "For add: http(s)/ftp/magnet URL to download." }),
			),
			handle: Type.Optional(
				Type.String({ description: "For pause/resume/rm: the dl-* job handle from add/list." }),
			),
			dir: Type.Optional(
				Type.String({ description: "For add: destination directory. Default cwd." }),
			),
		}),
		renderCall: renderCall(
			"download",
			(args) => String(args.url ?? args.handle ?? ""),
			(args) => String(args.action ?? ""),
		),
		renderResult(result, options, theme, context) {
			const details = result.details as DlResultDetails | undefined;
			const fallback = result.content
				.flatMap((part) => (part.type === "text" ? [part.text] : []))
				.join("\n");
			const body = details
				? details.ok
					? details.lines.join("\n") || `${details.action} ok`
					: (details.error ?? `${details.action} failed`)
				: fallback;
			const failed = context.isError || details?.ok === false;
			const downloads = details?.downloads;
			const target =
				details?.error ??
				details?.handle ??
				(downloads ? pluralize(downloads.length, "active download") : (body.split("\n")[0] ?? ""));
			const collapsed =
				!options.isPartial &&
				tickCollapse(
					"download",
					context.state as CollapseState,
					context.invalidate,
					options.expanded,
				);
			const component = {
				render(width: number): readonly string[] {
					const heading = renderRow(
						theme,
						details?.action ? `download · ${details.action}` : "download",
						target,
						details?.action === "add" && details.handle ? "queued" : "",
						failed ? "error" : "success",
						width,
					);
					// The call row carries the title; the heading only stands in once collapsed hides it.
					if (collapsed) return [heading];
					const shown = downloads && (options.expanded ? downloads : downloads.slice(0, 6));
					// The download widget rows carry their own indent; our rows go in the body column.
					return bodyRows(() =>
						downloads && shown
							? [
									...shown.flatMap(({ handle, status }) => [
										...renderDownloadWidget([status], width, theme).slice(1).map(indented),
										`${theme.fg("accent", handle)}${theme.fg("muted", ` · ${status.status}`)}`,
										status.errorMessage && theme.fg("error", status.errorMessage),
									]),
									downloads.length > shown.length &&
										moreText(downloads.length - shown.length, "more download", theme, context),
								]
							: details?.url
								? [
										`${theme.fg("muted", "Source · ")}${theme.fg("dim", details.url)}`,
										details.dir &&
											`${theme.fg("muted", "Destination · ")}${theme.fg("dim", details.dir)}`,
									]
								: [
										indented(
											renderDimPreview(body, theme, {
												maxLines: options.expanded || failed ? body.split("\n").length : 8,
												ctx: context,
											}),
										),
									],
					).render(width);
				},
				invalidate() {},
			};
			return collapsed || options.isPartial ? component : frameToolResult(component, theme, failed);
		},
		async execute(_id, params, signal, _onUpdate, ctx) {
			signal?.throwIfAborted();
			const p = params as { action: string; url?: string; handle?: string; dir?: string };
			try {
				const daemon = await abortable(mgr.connect(ctx), signal);
				signal?.throwIfAborted();
				if (p.action === "add") return makeActionResult(await handleAdd(mgr, daemon, p));
				if (p.action === "list") return makeActionResult(await handleList(mgr, daemon));
				if (p.action === "pause" || p.action === "resume" || p.action === "rm") {
					return makeActionResult(await handleGidOp(mgr, daemon, p.action, p.handle));
				}
				return makeActionResult(fail(p.action, `unknown action ${p.action}`));
			} catch (err) {
				return makeActionResult(fail(p.action, errMessage(err)));
			}
		},
	});
}

// Re-export pure helpers for tests.
export { downloadName, fraction, progressLine };
