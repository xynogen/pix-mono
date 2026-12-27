/**
 * ProcManager — owns spawned long-lived processes for one Pi session.
 *
 * Spawn shape (settled by design review):
 *   detached: true       → child leads its own process group (pgid === pid),
 *                          so we kill the whole tree via process.kill(-pgid).
 *   stdio: pipes          → the parent writes only the first MAX_LOG_BYTES to disk.
 *   child.unref()        → the child does not keep Pi alive.
 *
 * ponytail: stdout and stderr share one capped file. Their relative order depends
 * on pipe delivery. A process kept after a Pi crash loses its output pipes; a
 * separate recorder process would preserve capture across crashes.
 *
 * Crash reaper: each running process writes a pidfile {pgid, startTicks}. On the
 * next session_start we find pidfiles whose pgid is still alive AND whose start
 * ticks match (PID-reuse guard), then ask the user before killing.
 */

import { join } from "node:path";
import xterm from "@xterm/headless";
import { getErrorMessage } from "@xynogen/pix-runtime/errors";
import { type ChildProcess, runBinarySync, spawnShell } from "@xynogen/pix-runtime/exec";
import {
	closeSync,
	existsSync,
	mkdirSync,
	open,
	openSync,
	readdir,
	readdirSync,
	readFile,
	readFileSync,
	rmSync,
	statSync,
	writeFileSync,
	writeSync,
} from "@xynogen/pix-runtime/fs";
import { uniqueLfid } from "@xynogen/pix-runtime/lfid";
import { cacheDir } from "@xynogen/pix-runtime/paths";
import { currentPlatform } from "@xynogen/pix-runtime/platform";
import type { IPty } from "node-pty";
import { type LogView, logSince, MAX_LOG_LINES, type ProcMeta, tailLines } from "./format.ts";

export const PROC_DIR = join(cacheDir(), "proc");
const MAX_LOG_BYTES = 50 * 1024 * 1024; // 50 MiB

/** Best-effort cleanup: a failed fd close / file unlink / signal is not fatal here. */
function silent(fn: () => void): void {
	try {
		fn();
	} catch {
		// intentional: cleanup and signal calls race process exit; failure is expected and harmless
	}
}

interface LiveProc {
	meta: ProcMeta;
	child?: ChildProcess;
	logPath: string;
	fd?: number;
	bytes: number;
	cursor: number; // model's byte cursor into the log
	/** Interactive (PTY) process: accepts keys, has a rendered screen. */
	pty?: IPty;
	term?: InstanceType<typeof xterm.Terminal>;
}

/** Read /proc/<pid>/stat field 22 (start time in clock ticks). Linux only. */
function readStartTicks(pid: number): string | undefined {
	try {
		const stat = readFileSync(`/proc/${pid}/stat`, "utf8");
		// field 2 (comm) may contain spaces/parens; split after the last ')'.
		const rest = stat.slice(stat.lastIndexOf(")") + 2).split(" ");
		return rest[19]; // field 22 overall = index 19 after the comm split
	} catch {
		return undefined;
	}
}

/**
 * A group id we may signal. `kill(-1)` hits every process the user owns and
 * `kill(-0)` our own group, so anything <= 1 (or a corrupt pidfile value) is
 * refused before it reaches process.kill.
 */
function safeGroupId(pgid: unknown): pgid is number {
	return Number.isSafeInteger(pgid) && (pgid as number) > 1;
}

function killGroup(pgid: number, signal: NodeJS.Signals): void {
	if (!safeGroupId(pgid)) return;
	if (currentPlatform().os === "win32") {
		// No process groups on Windows: kill the tree by pid.
		silent(() => runBinarySync("taskkill", ["/pid", String(pgid), "/T", "/F"]));
		return;
	}
	silent(() => process.kill(-pgid, signal));
}

/** Is a process group still alive? signal 0 tests existence without killing. */
function pgidAlive(pgid: number): boolean {
	if (!safeGroupId(pgid)) return false;
	try {
		process.kill(-pgid, 0);
		return true;
	} catch {
		return false;
	}
}

/** Is one pid alive? Used for the session that owns a pidfile. */
function pidAlive(pid: unknown): boolean {
	if (!safeGroupId(pid)) return false;
	try {
		process.kill(pid, 0);
		return true;
	} catch {
		return false;
	}
}

interface PidFile {
	pgid: number;
	startTicks?: string;
	command: string;
	name?: string;
	cwd?: string;
	startTime?: number;
	/** Pi process that started it. A live owner means the process is not an orphan. */
	owner?: number;
}

interface Orphan {
	handle: string;
	pgid: number;
	command: string;
	name?: string;
	cwd?: string;
	startTime?: number;
}

export class ProcManager {
	private readonly procs = new Map<string, LiveProc>();
	private foreignStamp = -1;
	private foreignCache: ProcMeta[] = [];

	constructor(private readonly logMaxBytes = MAX_LOG_BYTES) {
		if (!Number.isSafeInteger(logMaxBytes) || logMaxBytes < 1)
			throw new Error("logMaxBytes must be a positive safe integer");
		mkdirSync(PROC_DIR, { recursive: true });
	}

	/** Unique handle across the cache dir — a crashed session's handle is never reissued. */
	private freshHandle(): string {
		return uniqueLfid((h) => this.procs.has(h) || existsSync(join(PROC_DIR, `${h}.log`)), {
			prefix: "proc",
		});
	}

	private pidPath(handle: string): string {
		return join(PROC_DIR, `${handle}.pid`);
	}
	private logPathFor(handle: string): string {
		return join(PROC_DIR, `${handle}.log`);
	}

	list(): ProcMeta[] {
		return [...this.procs.values()].map((p) => p.meta);
	}

	get(handle: string): LiveProc | undefined {
		return this.procs.get(handle);
	}

	/** Adopt a process kept from an earlier session so tools and widgets can manage it. */
	adoptOrphan(orphan: Orphan): ProcMeta {
		const existing = this.procs.get(orphan.handle);
		if (existing) return existing.meta;
		const meta: ProcMeta = {
			handle: orphan.handle,
			command: orphan.command,
			cwd: orphan.cwd ?? process.cwd(),
			name: orphan.name,
			pid: orphan.pgid,
			pgid: orphan.pgid,
			startTime: orphan.startTime ?? Date.now(),
			startTicks: readStartTicks(orphan.pgid),
			status: "running",
			capped: false,
		};
		this.procs.set(orphan.handle, {
			meta,
			logPath: this.logPathFor(orphan.handle),
			bytes: 0,
			cursor: 0,
		});
		return meta;
	}

	/** Spawn a detached process; the child writes stdout+stderr to its log file. */
	start(command: string, cwd: string, name?: string): ProcMeta {
		const handle = this.freshHandle();
		const logPath = this.logPathFor(handle);
		const fd = openSync(logPath, "w");
		let child: ChildProcess;
		try {
			child = spawnShell(command, {
				cwd,
				detached: currentPlatform().os !== "win32", // win32: detached opens a console and breaks the pipes
				stdio: ["ignore", "pipe", "pipe"],
			});
		} catch (err) {
			closeSync(fd);
			rmSync(logPath, { force: true });
			throw err;
		}
		// Spawn failures (bad cwd, missing shell) arrive as an async 'error' event;
		// without a listener Node rethrows it and takes Pi down.
		child.on("error", (err) => {
			const live = this.procs.get(handle);
			if (!live) return; // failed before registration; start() already threw
			live.meta.status = "exited";
			live.meta.logError ??= err.message;
			this.closeFd(live);
			silent(() => rmSync(this.pidPath(handle), { force: true }));
		});
		const pid = child.pid;
		if (!safeGroupId(pid)) {
			closeSync(fd);
			rmSync(logPath, { force: true });
			throw new Error(
				existsSync(cwd) ? `failed to start: ${command}` : `cwd does not exist: ${cwd}`,
			);
		}
		child.unref();
		const meta: ProcMeta = {
			handle,
			command,
			cwd,
			name,
			pid,
			pgid: pid, // detached leader → pgid === pid
			startTime: Date.now(),
			startTicks: readStartTicks(pid),
			status: "running",
			capped: false,
		};
		const live: LiveProc = { meta, child, logPath, fd, bytes: 0, cursor: 0 };
		for (const stream of [child.stdout, child.stderr]) {
			stream?.on("data", (chunk: Buffer) => this.record(live, chunk));
			if (stream && "unref" in stream && typeof stream.unref === "function") stream.unref();
		}
		this.register(live);
		child.on("close", (code, signal) => {
			meta.status = signal ? "killed" : "exited";
			meta.exitCode = code ?? undefined;
			this.closeFd(live);
			silent(() => rmSync(this.pidPath(handle), { force: true }));
		});
		return meta;
	}

	/** Append a chunk to the capped log file. A write failure stops recording, not the process. */
	private record(live: LiveProc, chunk: Buffer | string): void {
		const { meta } = live;
		const buf = typeof chunk === "string" ? Buffer.from(chunk) : chunk;
		const length = Math.min(buf.length, this.logMaxBytes - live.bytes);
		let offset = 0;
		try {
			while (offset < length && live.fd !== undefined) {
				const written = writeSync(live.fd, buf, offset, length - offset);
				if (!written) throw new Error("process log write made no progress");
				offset += written;
				live.bytes += written;
			}
		} catch (err) {
			// A throw here would be uncaught (stream listener). Stop recording
			// (disk full, fd closed) and say why; the process keeps running.
			meta.capped = true;
			meta.logError = getErrorMessage(err);
			this.closeFd(live);
			return;
		}
		if (live.bytes >= this.logMaxBytes) meta.capped = true;
	}

	private register(live: LiveProc): void {
		const { meta } = live;
		this.procs.set(meta.handle, live);
		writeFileSync(
			this.pidPath(meta.handle),
			JSON.stringify({
				pgid: meta.pgid,
				startTicks: meta.startTicks,
				command: meta.command,
				name: meta.name,
				cwd: meta.cwd,
				startTime: meta.startTime,
				owner: process.pid,
			}),
		);
	}

	/** Spawn in a pseudo-terminal (ConPTY on Windows) so prompts, keys and TUIs work. */
	async startPty(
		command: string,
		cwd: string,
		name?: string,
		cols = 120,
		rows = 30,
	): Promise<ProcMeta> {
		// Lazy: node-pty is a native module; a failed build must only disable interactive mode.
		const pty = await import("node-pty")
			.then((m) => m.default)
			.catch((err: unknown) => {
				throw new Error(
					`interactive mode needs the node-pty native module (${err instanceof Error ? err.message.split("\n")[0] : err})`,
				);
			});
		const handle = this.freshHandle();
		const logPath = this.logPathFor(handle);
		const win = currentPlatform().os === "win32";
		const proc = pty.spawn(
			win ? "cmd.exe" : "/bin/sh",
			win ? ["/d", "/s", "/c", command] : ["-c", command],
			{ cwd, cols, rows, name: "xterm-256color", env: process.env as Record<string, string> },
		);
		const fd = openSync(logPath, "w");
		const meta: ProcMeta = {
			handle,
			command,
			cwd,
			name,
			pid: proc.pid,
			pgid: proc.pid, // node-pty makes the child a session leader (POSIX)
			startTime: Date.now(),
			startTicks: readStartTicks(proc.pid),
			status: "running",
			capped: false,
			interactive: true,
		};
		const term = new xterm.Terminal({ cols, rows, scrollback: 1000, allowProposedApi: true });
		const live: LiveProc = { meta, logPath, fd, bytes: 0, cursor: 0, pty: proc, term };
		proc.onData((data) => {
			this.record(live, data);
			term.write(data);
		});
		proc.onExit(({ exitCode, signal }) => {
			meta.status = signal ? "killed" : "exited";
			meta.exitCode = exitCode;
			this.closeFd(live);
			silent(() => rmSync(this.pidPath(handle), { force: true }));
		});
		this.register(live);
		return meta;
	}

	/** Send text and named keys to an interactive process. */
	send(handle: string, input: string, keys: string[] = []): { ok: boolean; note: string } {
		const live = this.procs.get(handle);
		if (!live) return { ok: false, note: `unknown handle ${handle}` };
		if (!live.pty)
			return { ok: false, note: `${handle} is not interactive — start it with interactive: true` };
		if (live.meta.status !== "running") return { ok: false, note: `${handle} is not running` };
		const seqs: string[] = [];
		for (const k of keys) {
			const seq = keySequence(k);
			if (seq === undefined) return { ok: false, note: `unknown key "${k}"` };
			seqs.push(seq);
		}
		live.pty.write(input + seqs.join(""));
		return { ok: true, note: `sent to ${handle}` };
	}

	/** Rendered terminal screen (what a user would see), trailing blank rows dropped. */
	async screen(handle: string): Promise<string[] | undefined> {
		const term = this.procs.get(handle)?.term;
		if (!term) return undefined;
		await new Promise<void>((r) => term.write("", r)); // flush pending parser input
		const buf = term.buffer.active;
		const lines: string[] = [];
		for (let y = 0; y < term.rows; y++)
			lines.push(buf.getLine(buf.viewportY + y)?.translateToString(true) ?? "");
		while (lines.length && !lines.at(-1)) lines.pop();
		return lines;
	}

	private closeFd(live: LiveProc): void {
		if (live.fd !== undefined) {
			silent(() => closeSync(live.fd as number));
			live.fd = undefined;
		}
	}

	/** Update the status of an adopted process whose original parent is gone. */
	checkCap(handle: string): void {
		const live = this.procs.get(handle);
		if (live?.meta.status !== "running") return;
		if (!live.child && !live.pty && !pgidAlive(live.meta.pgid)) {
			live.meta.status = "exited";
			silent(() => rmSync(this.pidPath(handle), { force: true }));
			return;
		}
		if (!live.child && !live.pty) {
			try {
				live.meta.capped = statSync(live.logPath).size >= this.logMaxBytes;
			} catch {
				// An adopted process can lack its old log.
			}
		}
	}

	/** Cursor read — new complete lines since the model's last call. */
	async logsSince(
		handle: string,
	): Promise<(LogView & { logPath: string; capped: boolean; logError?: string }) | undefined> {
		const live = this.procs.get(handle);
		if (!live) return undefined;
		const text = await this.readLog(live.logPath);
		const view = logSince(text, live.cursor);
		live.cursor = view.offset;
		return {
			...view,
			logPath: live.logPath,
			capped: live.meta.capped,
			logError: live.meta.logError,
		};
	}

	/** Forced tail read — last n lines, does NOT move the model cursor. */
	async logsTail(
		handle: string,
		n: number,
	): Promise<{ lines: string[]; logPath: string; capped: boolean; logError?: string } | undefined> {
		const live = this.procs.get(handle);
		const logPath = live?.logPath ?? (this.isForeign(handle) ? this.logPathFor(handle) : undefined);
		if (!logPath) return undefined;
		const lines = await this.readTail(logPath, n);
		return {
			lines,
			logPath,
			capped: live?.meta.capped ?? false,
			logError: live?.meta.logError,
		};
	}

	/** Freshest complete line, for the widget/list. Does not move any cursor. */
	async lastLine(handle: string): Promise<string | undefined> {
		const live = this.procs.get(handle);
		if (!live) return undefined;
		return (await this.readTail(live.logPath, 1)).at(-1);
	}

	private async readTail(path: string, n: number): Promise<string[]> {
		let file: Awaited<ReturnType<typeof open>> | undefined;
		try {
			file = await open(path, "r");
			let offset = (await file.stat()).size;
			const chunks: Buffer[] = [];
			let newlines = 0;
			const count = Math.min(Math.max(1, Math.floor(n)), MAX_LOG_LINES);
			while (offset > 0 && newlines <= count) {
				const size = Math.min(offset, 8192);
				offset -= size;
				const chunk = Buffer.allocUnsafe(size);
				const { bytesRead } = await file.read(chunk, 0, size, offset);
				if (!bytesRead) break;
				const data = chunk.subarray(0, bytesRead);
				chunks.unshift(data);
				for (const byte of data) if (byte === 10) newlines++;
			}
			const lines = Buffer.concat(chunks).toString("utf8").split("\n");
			if (lines.at(-1) === "") lines.pop();
			return tailLines(lines, count);
		} catch {
			return [];
		} finally {
			await file?.close();
		}
	}

	private async readLog(path: string): Promise<string> {
		try {
			return await readFile(path, "utf8");
		} catch {
			return "";
		}
	}

	/** SIGTERM the whole group, then SIGKILL after grace. Works on another session's processes too. */
	async stop(handle: string, graceMs = 2000): Promise<{ ok: boolean; note: string }> {
		const live = this.procs.get(handle);
		if (!live) return this.stopForeign(handle, graceMs);
		if (live.meta.status !== "running") {
			return {
				ok: true,
				note: `already ${live.meta.status === "killed" ? "killed" : `exited(${live.meta.exitCode ?? "?"})`}`,
			};
		}
		if (live.pty && currentPlatform().os === "win32") {
			silent(() => live.pty?.kill()); // ConPTY: no process groups
			return { ok: true, note: `${handle} stopped` };
		}
		killGroup(live.meta.pgid, "SIGTERM");
		await new Promise((r) => setTimeout(r, graceMs));
		if (live.meta.status === "running") {
			killGroup(live.meta.pgid, "SIGKILL");
		}
		return { ok: true, note: `${handle} stopped` };
	}

	/** Remove a stopped process + its files. Refuses while running. */
	rm(handle: string): { ok: boolean; note: string } {
		const live = this.procs.get(handle);
		if (!live) return { ok: false, note: `unknown handle ${handle}` };
		if (live.meta.status === "running")
			return { ok: false, note: `${handle} still running — stop it first` };
		this.closeFd(live);
		silent(() => rmSync(live.logPath, { force: true }));
		silent(() => rmSync(this.pidPath(handle), { force: true }));
		this.procs.delete(handle);
		return { ok: true, note: `${handle} removed` };
	}

	private isForeign(handle: string): boolean {
		return this.foreignCache.some((m) => m.handle === handle);
	}

	private async stopForeign(
		handle: string,
		graceMs: number,
	): Promise<{ ok: boolean; note: string }> {
		const meta = this.foreign().find((m) => m.handle === handle);
		if (!meta) return { ok: false, note: `unknown handle ${handle}` };
		killGroup(meta.pgid, "SIGTERM");
		await new Promise((r) => setTimeout(r, graceMs));
		if (pgidAlive(meta.pgid)) killGroup(meta.pgid, "SIGKILL");
		// The owner's exit handler would remove it, but the owner may be gone.
		silent(() => rmSync(this.pidPath(handle), { force: true }));
		return { ok: true, note: `${handle} stopped` };
	}

	/**
	 * Live processes another session started (subagent, other Pi). stop/rm work on them.
	 * Pidfiles are re-parsed only when PROC_DIR's mtime moves (an entry was added
	 * or removed); otherwise a call costs one stat plus one signal-0 per row.
	 */
	foreign(): ProcMeta[] {
		try {
			const stamp = statSync(PROC_DIR).mtimeMs;
			if (stamp !== this.foreignStamp) {
				this.foreignStamp = stamp;
				this.foreignCache = [];
				for (const f of readdirSync(PROC_DIR)) {
					if (!f.endsWith(".pid")) continue;
					const handle = f.slice(0, -4);
					let raw: PidFile;
					try {
						raw = JSON.parse(readFileSync(join(PROC_DIR, f), "utf8")) as PidFile;
					} catch {
						continue; // half-written or corrupt pidfile; the next dir change re-reads it
					}
					if (!safeGroupId(raw.pgid)) continue;
					const ticks = readStartTicks(raw.pgid);
					if (raw.startTicks && ticks && raw.startTicks !== ticks) continue; // pid reused
					this.foreignCache.push({
						handle,
						command: raw.command,
						cwd: raw.cwd ?? "",
						name: raw.name,
						pid: raw.pgid,
						pgid: raw.pgid,
						startTime: raw.startTime ?? Date.now(),
						startTicks: raw.startTicks,
						status: "running",
						capped: false,
						foreign: true,
					});
				}
			}
		} catch {
			return []; // PROC_DIR missing or unreadable: nothing to show
		}
		return this.foreignCache.filter((m) => !this.procs.has(m.handle) && pgidAlive(m.pgid));
	}

	/** Find orphaned process groups from a dead session (pgid alive + start ticks match). */
	async findOrphans(): Promise<Orphan[]> {
		let files: string[];
		try {
			files = await readdir(PROC_DIR);
		} catch {
			return [];
		}
		const orphans: Orphan[] = [];
		for (const f of files) {
			if (!f.endsWith(".pid")) continue;
			const handle = f.slice(0, -4);
			if (this.procs.has(handle)) continue; // ours, this session
			try {
				const raw = JSON.parse(await readFile(join(PROC_DIR, f), "utf8")) as PidFile;
				if (!safeGroupId(raw.pgid) || !pgidAlive(raw.pgid)) {
					rmSync(join(PROC_DIR, f), { force: true }); // stale or corrupt pidfile
					continue;
				}
				// PID-reuse guard: the leader's current start ticks must match.
				const nowTicks = readStartTicks(raw.pgid);
				if (raw.startTicks && nowTicks && raw.startTicks !== nowTicks) {
					rmSync(join(PROC_DIR, f), { force: true }); // pgid recycled — not ours
					continue;
				}
				// Another live session (a subagent here, or another Pi) still owns it.
				if (raw.owner === process.pid || pidAlive(raw.owner)) continue;
				orphans.push({
					handle,
					pgid: raw.pgid,
					command: raw.command,
					name: raw.name,
					cwd: raw.cwd,
					startTime: raw.startTime,
				});
			} catch {
				// unreadable/corrupt pidfile — skip it, do not fail the whole scan
			}
		}
		return orphans;
	}

	/** Kill a specific orphan group (used after the user approves the reap prompt). */
	killOrphan(o: Orphan): void {
		killGroup(o.pgid, "SIGKILL");
		silent(() => rmSync(this.pidPath(o.handle), { force: true }));
	}

	/** SIGTERM every child this session owns and clear fds. Call on session_shutdown. */
	async shutdown(): Promise<void> {
		for (const [handle] of this.procs) {
			await this.stop(handle, 500);
		}
		for (const live of this.procs.values()) this.closeFd(live);
	}
}

const KEYS: Record<string, string> = {
	enter: "\r",
	return: "\r",
	tab: "\t",
	space: " ",
	escape: "\x1b",
	esc: "\x1b",
	backspace: "\x7f",
	delete: "\x1b[3~",
	up: "\x1b[A",
	down: "\x1b[B",
	right: "\x1b[C",
	left: "\x1b[D",
	home: "\x1b[H",
	end: "\x1b[F",
	pageup: "\x1b[5~",
	pagedown: "\x1b[6~",
	insert: "\x1b[2~",
	"s-tab": "\x1b[Z",
	f1: "\x1bOP",
	f2: "\x1bOQ",
	f3: "\x1bOR",
	f4: "\x1bOS",
	f5: "\x1b[15~",
	f6: "\x1b[17~",
	f7: "\x1b[18~",
	f8: "\x1b[19~",
	f9: "\x1b[20~",
	f10: "\x1b[21~",
	f11: "\x1b[23~",
	f12: "\x1b[24~",
};

/**
 * Key name → bytes. `C-x`/`Ctrl-x` is a control char, `M-x`/`Alt-x` is ESC+x.
 * ponytail: terminals cannot tell Ctrl-Shift-a from Ctrl-a, so `C-S-a` sends Ctrl-A.
 */
export function keySequence(key: string): string | undefined {
	const named = KEYS[key.toLowerCase()];
	if (named) return named;
	// Modified arrows/home/end (xterm): ESC [ 1 ; <mod> <letter>, mod = 1 + shift(1) + alt(2) + ctrl(4).
	const arrow = /^((?:(?:c|ctrl|m|alt|s|shift)-)+)(up|down|right|left|home|end)$/i.exec(key);
	if (arrow) {
		const mods = (arrow[1] ?? "").toLowerCase().split("-");
		const mod =
			1 +
			(mods.some((x) => x === "s" || x === "shift") ? 1 : 0) +
			(mods.some((x) => x === "m" || x === "alt") ? 2 : 0) +
			(mods.some((x) => x === "c" || x === "ctrl") ? 4 : 0);
		const letter = { up: "A", down: "B", right: "C", left: "D", home: "H", end: "F" }[
			arrow[2]?.toLowerCase() as string
		];
		return `\x1b[1;${mod}${letter}`;
	}
	const m = /^(c|ctrl|m|alt)((?:-s|-shift)?)-(.)$/i.exec(key);
	if (!m) return undefined;
	const ch = m[3] as string;
	if (m[1]?.toLowerCase().startsWith("m") || m[1]?.toLowerCase() === "alt")
		return `\x1b${m[2] ? ch.toUpperCase() : ch}`;
	const code = ch.toUpperCase().charCodeAt(0);
	return code >= 64 && code <= 95 ? String.fromCharCode(code & 31) : undefined;
}

export { MAX_LOG_LINES };
