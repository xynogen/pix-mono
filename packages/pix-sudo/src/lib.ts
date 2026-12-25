/**
 * Pure / side-effect-free helpers extracted from index.ts so they can be
 * unit-tested without spawning real sudo or loading the Pi extension host.
 */

import { runBinary } from "@xynogen/pix-runtime/exec";
import type { FileView } from "@xynogen/pix-runtime/files";
import { DEFAULT_MAX_BYTES, DEFAULT_MAX_LINES } from "@xynogen/pix-runtime/host";

// Pi's own tool-output limits (50KB / 2000 lines), so every tool caps the same way.
export const MAX_OUTPUT_BYTES = DEFAULT_MAX_BYTES;
export const MAX_OUTPUT_LINES = DEFAULT_MAX_LINES;

// ── sudo stderr filter ───────────────────────────────────────────────────────

/** Strip the "[sudo] password for …:" prompt lines that sudo writes to stderr. */
export function filterSudoPrompt(raw: string): string {
	return raw
		.split("\n")
		.filter((l) => !/^\[sudo\] password/i.test(l))
		.join("\n");
}

// ── Auth-failure detection ───────────────────────────────────────────────────

export function detectAuthFailure(code: number, stderr: string): boolean {
	if (code === 0) return false;
	const lower = stderr.toLowerCase();
	return (
		lower.includes("incorrect password") ||
		lower.includes("authentication failure") ||
		lower.includes("sorry,") ||
		stderr.includes("3 incorrect password attempts")
	);
}

// ── sudo runner ──────────────────────────────────────────────────────────────

export interface SudoResult {
	stdout: string;
	stderr: string;
	code: number;
	/** True when sudo itself refused the credentials; the command never ran. */
	rejected?: boolean;
	/** Set by file actions: what the result card draws. */
	view?: FileView;
}

/**
 * Validate a sudo password with a minimal command and refresh the PAM ticket.
 * This keeps password checking separate from the requested command, so the UI
 * does not display "Checking password…" for the command's full runtime.
 */
export function validateSudoPassword(password: string, signal?: AbortSignal): Promise<SudoResult> {
	return spawnSudo(["-S", "-v"], password, signal);
}

/**
 * True when sudo has a valid cached PAM ticket — `sudo -n true` exits 0
 * without prompting. Lets the caller skip the password stage on repeat calls
 * within the system sudoers timeout (default ~15 min).
 */
export async function hasValidTicket(signal?: AbortSignal): Promise<boolean> {
	try {
		const result = await runBinary("sudo", ["-n", "true"], { signal });
		return result.code === 0;
	} catch {
		signal?.throwIfAborted();
		return false;
	}
}

/** Printed to stderr once sudo has let us in: from then on stderr belongs to the command. */
export const SUDO_STARTED = "__pix_sudo_started__";

/**
 * Run `command` via `sudo -S -- sh -c <command>`. With a `password`, `-k`
 * makes sudo ignore any cached ticket and always read the password from stdin,
 * so it never leaks into the command's stdin and never depends on the ticket
 * `sudo -v` left behind (tickets are per-tty/ppid and may not carry over).
 * An empty `password` relies on a cached ticket. Returns stdout, stderr
 * (prompt lines stripped), and exit code.
 */
export async function runWithSudo(
	command: string,
	password: string,
	signal?: AbortSignal,
	input?: string,
): Promise<SudoResult> {
	// An empty prompt keeps sudo from gluing its prompt onto the marker line.
	const flags = [...(password ? ["-k"] : []), "-S", "-p", ""];
	const script = `echo ${SUDO_STARTED} >&2; exec sh -c "$1"`;
	const args = [...flags, "--", "sh", "-c", script, "sh", command];
	const result = await spawnSudo(args, password, signal, input);
	const stderr = result.stderr.replace(`${SUDO_STARTED}\n`, "");
	const rejected = stderr === result.stderr && detectAuthFailure(result.code, stderr);
	return { ...result, stderr, ...(rejected ? { rejected } : {}) };
}

async function spawnSudo(
	args: string[],
	password: string,
	signal?: AbortSignal,
	input = "",
): Promise<SudoResult> {
	const result = await runBinary("sudo", args, {
		signal,
		input: `${password}\n${input}`,
		maxBuffer: 70 * 1024 * 1024,
	});
	return { stdout: result.stdout, stderr: filterSudoPrompt(result.stderr), code: result.code ?? 1 };
}
