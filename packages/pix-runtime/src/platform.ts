/**
 * platform.ts — one host description for binary selection and OS branches.
 *
 * Pure except for two cached probes (glibc via `process.report`, WSL via
 * `/proc/version`); every input is injectable so tests cover all hosts.
 */

import { readFileSync } from "node:fs";
import { availableParallelism, release, totalmem } from "node:os";

export type HostOs = "win32" | "linux" | "darwin" | "android";
export type HostArch = "x64" | "arm64";

export interface HostPlatform {
	os: HostOs;
	arch: HostArch;
	/** Linux C library; undefined elsewhere. */
	libc?: "glibc" | "musl";
	/** Linux kernel under Windows Subsystem for Linux. */
	wsl: boolean;
	/** Termux on Android. */
	termux: boolean;
	/** Executable suffix. */
	exe: "" | ".exe";
}

export interface HostProbe {
	platform?: NodeJS.Platform;
	arch?: string;
	env?: NodeJS.ProcessEnv;
	/** glibc runtime version, or undefined on musl. */
	glibcVersion?: () => string | undefined;
	/** Contents of `/proc/version`, or undefined when unreadable. */
	procVersion?: () => string | undefined;
}

function defaultGlibc(): string | undefined {
	try {
		// The report reverse-resolves every open socket, synchronously: with a slow
		// resolver that freezes startup for minutes. Only the header is needed.
		const node = process.report as { excludeNetwork?: boolean } | undefined;
		if (node) node.excludeNetwork = true;
		const report = process.report?.getReport() as { header?: { glibcVersionRuntime?: string } };
		return report?.header?.glibcVersionRuntime;
	} catch {
		return undefined;
	}
}

function defaultProcVersion(): string | undefined {
	try {
		return readFileSync("/proc/version", "utf-8");
	} catch {
		return undefined;
	}
}

/** Describe the current host (or an injected one). */
export function hostPlatform(probe: HostProbe = {}): HostPlatform {
	const platform = probe.platform ?? process.platform;
	const env = probe.env ?? process.env;
	const arch: HostArch = (probe.arch ?? process.arch) === "arm64" ? "arm64" : "x64";
	const termux = Boolean(env.TERMUX_VERSION) || platform === "android";
	if (platform === "win32") return { os: "win32", arch, wsl: false, termux: false, exe: ".exe" };
	if (platform === "darwin") return { os: "darwin", arch, wsl: false, termux: false, exe: "" };
	if (termux) return { os: "android", arch, wsl: false, termux: true, exe: "" };
	const glibc = (probe.glibcVersion ?? defaultGlibc)();
	const wsl =
		Boolean(env.WSL_DISTRO_NAME || env.WSLENV) ||
		/microsoft|wsl/i.test((probe.procVersion ?? defaultProcVersion)() ?? "");
	return { os: "linux", arch, libc: glibc ? "glibc" : "musl", wsl, termux: false, exe: "" };
}

let cached: HostPlatform | undefined;

/** Cached {@link hostPlatform} for the running process. */
export function currentPlatform(): HostPlatform {
	cached ??= hostPlatform();
	return cached;
}

/**
 * True when an RPC client (Paseo, ACP bridges) drives this process. Extensions use it
 * while loading, before `ctx.mode` exists, to leave terminal-only features unregistered.
 * ponytail: reads the CLI flag, so an SDK host that embeds Pi is not detected.
 */
export function isRpcHost(argv: readonly string[] = process.argv): boolean {
	return argv[argv.lastIndexOf("--mode") + 1] === "rpc";
}

/** What a feature needs from the host to do its whole job. */
export interface HostRequirements {
	/** Operating systems it works on. Omit for all. */
	os?: readonly HostOs[];
	/** It needs Pi's own terminal UI, which an RPC client does not have. */
	terminal?: boolean;
}

/** The one gate for registration: a feature that returns false here is not registered at all. */
export function hostSupports(
	needs: HostRequirements,
	os: HostOs = currentPlatform().os,
	argv: readonly string[] = process.argv,
): boolean {
	if (needs.os && !needs.os.includes(os)) return false;
	return !(needs.terminal && isRpcHost(argv));
}

/** Inside a handler: Pi's own terminal UI is on screen. False in RPC, JSON and print modes. */
export function hasTerminal(ctx: { mode?: string }): boolean {
	return ctx.mode === "tui";
}

/** Inside a handler: an RPC client answers dialogs and draws the transcript itself. */
export function isRpcClient(ctx: { mode?: string } | undefined): boolean {
	return ctx?.mode === "rpc";
}

/** One line about this machine for the model, e.g. `linux x64 (kernel 6.8.0), 2 CPUs, 3.6 GB RAM`. */
export function hostSummary(host: HostPlatform = currentPlatform()): string {
	const os = host.os === "win32" ? "windows" : host.os === "darwin" ? "macos" : host.os;
	const extra = [`kernel ${release()}`, host.wsl && "WSL", host.libc === "musl" && "musl"];
	const ram = (totalmem() / 1024 ** 3).toFixed(1);
	return `${os} ${host.arch} (${extra.filter(Boolean).join(", ")}), ${availableParallelism()} CPUs, ${ram} GB RAM`;
}
