import { expect, mock, test } from "bun:test";
import * as exec from "@xynogen/pix-runtime/exec";

// Capture what would be spawned; no real sudo runs.
let reply = { stdout: "", stderr: "", code: 0 };
const calls: { args: readonly string[]; input: unknown }[] = [];
mock.module("@xynogen/pix-runtime/exec", () => ({
	...exec,
	runBinary: async (_name: string, args: readonly string[], opts: { input?: unknown }) => {
		calls.push({ args, input: opts.input });
		return reply;
	},
}));

const { runWithSudo, SUDO_STARTED } = await import("../src/lib.ts");

const wrapped = ["--", "sh", "-c", `echo ${SUDO_STARTED} >&2; exec sh -c "$1"`, "sh", "id"];

// Regression: the command used to rely on the ticket `sudo -v` left behind.
// Tickets are per-tty/ppid, so a fresh sudo got an empty password and failed.
test("runWithSudo with a password ignores cached tickets and sends the password", async () => {
	calls.length = 0;
	await runWithSudo("id", "secret");
	expect(calls).toEqual([{ args: ["-k", "-S", "-p", "", ...wrapped], input: "secret\n" }]);
});

test("runWithSudo without a password relies on the cached ticket", async () => {
	calls.length = 0;
	await runWithSudo("id", "");
	expect(calls).toEqual([{ args: ["-S", "-p", "", ...wrapped], input: "\n" }]);
});

test("sudo rejection is read from sudo's stderr, never the command's", async () => {
	const run = (stderr: string) => {
		reply = { stdout: "", stderr, code: 1 };
		return runWithSudo("id", "pw");
	};
	expect(await run(`${SUDO_STARTED}\nSorry, this package is held\n`)).toEqual({
		code: 1,
		stdout: "",
		stderr: "Sorry, this package is held\n",
	});
	expect(await run("sudo: 1 incorrect password attempt\n")).toMatchObject({ rejected: true });
});
