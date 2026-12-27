/**
 * Masked desktop dialog for a password or secret, for hosts with no masked input
 * (RPC/ACP clients). The value goes from the dialog process straight to Pi, so the
 * client, its logs and the model never see it.
 *
 * ponytail: zenity (Linux) and osascript (macOS) only; add kdialog or Windows on demand.
 */

import { lookupTool } from "./binaries/index.ts";
import { type BinaryExecOptions, type BinaryRunResult, runBinary } from "./exec.ts";
import { currentPlatform, type HostPlatform } from "./platform.ts";

export interface SecretDialogOptions {
	title: string;
	/** Line above the input field. */
	label: string;
	signal?: AbortSignal;
	timeoutMs?: number;
}

export type SecretDialogResult =
	| { action: "entered"; value: string }
	| { action: "cancelled" | "timeout" };

/** Host seam: tests replace it so no real dialog opens. */
export interface SecretDialogHost {
	env?: NodeJS.ProcessEnv;
	host?: HostPlatform;
	run?: (name: string, args: string[], opts: BinaryExecOptions) => Promise<BinaryRunResult>;
}

/** The dialog program for this machine, or undefined when there is no desktop to show it on. */
export function secretDialogTool({
	env = process.env,
	host = currentPlatform(),
}: SecretDialogHost = {}): "zenity" | "osascript" | undefined {
	const name = host.os === "darwin" ? "osascript" : host.os === "linux" ? "zenity" : undefined;
	if (!name) return undefined;
	if (name === "zenity" && !env.DISPLAY && !env.WAYLAND_DISPLAY) return undefined;
	return lookupTool(name, { env, host }).state === "ok" ? name : undefined;
}

export async function askSecretDialog(
	tool: "zenity" | "osascript",
	{ title, label, signal, timeoutMs }: SecretDialogOptions,
	{ run = runBinary }: SecretDialogHost = {},
): Promise<SecretDialogResult> {
	const args =
		tool === "zenity"
			? ["--entry", "--hide-text", `--title=${title}`, `--text=${label}`]
			: [
					// Texts are passed as argv, never spliced into the script source.
					"-e",
					"on run argv",
					"-e",
					'text returned of (display dialog (item 1 of argv) with title (item 2 of argv) default answer "" with hidden answer)',
					"-e",
					"end run",
					label,
					title,
				];
	const result = await run(tool, args, { signal, timeoutMs });
	if (result.timedOut) return { action: "timeout" };
	if (result.code === 0) return { action: "entered", value: result.stdout.replace(/\r?\n$/, "") };
	// Cancel: zenity exits 1 (GTK warnings may be on stderr), osascript reports error -128.
	const cancelled = tool === "zenity" ? result.code === 1 : result.stderr.includes("-128");
	if (cancelled) return { action: "cancelled" };
	throw new Error(`Password dialog failed (${tool}): ${result.stderr.trim() || result.code}`);
}
