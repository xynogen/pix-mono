import { expect, test } from "bun:test";
import type { BinaryRunResult } from "../src/exec.ts";
import { currentPlatform } from "../src/platform.ts";
import { askSecretDialog, secretDialogTool } from "../src/secret-dialog.ts";

const options = { title: "Root", label: "Sudo password:" };

function runner(result: Partial<BinaryRunResult>) {
	const calls: { name: string; args: string[] }[] = [];
	return {
		calls,
		run: async (name: string, args: string[]): Promise<BinaryRunResult> => {
			calls.push({ name, args });
			return {
				code: 0,
				stdout: "",
				stderr: "",
				stdoutBytes: Buffer.alloc(0),
				timedOut: false,
				truncated: false,
				tool: { name, path: name, source: "path" },
				...result,
			};
		},
	};
}

test("no dialog without a desktop session or on Windows", () => {
	const host = currentPlatform();
	expect(secretDialogTool({ env: {}, host: { ...host, os: "linux" } })).toBeUndefined();
	expect(
		secretDialogTool({ env: { DISPLAY: ":0" }, host: { ...host, os: "win32" } }),
	).toBeUndefined();
});

test("returns the typed value and removes only the final newline", async () => {
	const host = runner({ stdout: " pa ss \n" });
	expect(await askSecretDialog("zenity", options, host)).toEqual({
		action: "entered",
		value: " pa ss ",
	});
	expect(host.calls[0]?.args).toContain("--hide-text");
});

test("osascript receives the texts as arguments, not as script source", async () => {
	const host = runner({ stdout: "x\n" });
	const label = '" & (do shell script "id") & "';
	await askSecretDialog("osascript", { ...options, label }, host);
	const args = host.calls[0]?.args ?? [];
	expect(args.slice(-2)).toEqual([label, "Root"]);
	expect(args.slice(0, -2).join("\n")).not.toContain("do shell script");
});

test("separates cancel, timeout and failure", async () => {
	const ask = (tool: "zenity" | "osascript", result: Partial<BinaryRunResult>) =>
		askSecretDialog(tool, options, runner(result));
	expect(await ask("zenity", { code: 1, stderr: "Gtk-WARNING" })).toEqual({ action: "cancelled" });
	expect(await ask("osascript", { code: 1, stderr: "User canceled. (-128)" })).toEqual({
		action: "cancelled",
	});
	expect(await ask("zenity", { code: null, timedOut: true })).toEqual({ action: "timeout" });
	await expect(ask("zenity", { code: 255, stderr: "cannot open display" })).rejects.toThrow(
		"cannot open display",
	);
});
