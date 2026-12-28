import { expect, mock, test } from "bun:test";

const exec = await import("@xynogen/pix-runtime/exec");
const runBinary = mock(async (_name: string, _args: string[]) => ({
	code: 0,
	stdout: "",
	stderr: "",
}));
mock.module("@xynogen/pix-runtime/exec", () => ({ ...exec, runBinary }));

const { probeKeyAuth, probePasswordAuth, probeSudoPassword, runSsh, SUDO_STARTED } = await import(
	"../src/lib.ts"
);
const { validatorFor } = await import("../src/auth.ts");

test("login probes work with Windows shells and only retry on auth rejection", async () => {
	const host = { host: "node.invalid", user: "user" };
	await expect(probeKeyAuth(host, "none")).resolves.toBe("ok");
	await expect(probePasswordAuth(host, "none", "test-password")).resolves.toBe(true);
	expect(runBinary.mock.calls.map(([name, args]) => [name, args.at(-1)])).toEqual([
		["ssh", "exit 0"],
		["sshpass", "exit 0"],
	]);

	runBinary.mockResolvedValue({
		code: 255,
		stdout: "",
		stderr: "exec request failed on channel 0",
	});
	await expect(probeKeyAuth(host, "none")).resolves.toBe("unreachable");
	await expect(probePasswordAuth(host, "none", "test-password")).resolves.toBe(true);

	runBinary.mockResolvedValue({
		code: 255,
		stdout: "",
		stderr: "user@node.invalid: Permission denied (publickey,password).\r\n",
	});
	await expect(probeKeyAuth(host, "none")).resolves.toBe("auth");
	await expect(probePasswordAuth(host, "none", "test-password")).resolves.toBe(false);

	runBinary.mockResolvedValue({ code: 5, stdout: "", stderr: "" });
	await expect(probePasswordAuth(host, "none", "test-password")).resolves.toBe(false);
});

test("remote sudo rejection is read from sudo's stderr, never the command's", async () => {
	const run = (stderr: string) => {
		runBinary.mockResolvedValue({ code: 1, stdout: "", stderr });
		return runSsh({ host: "node.invalid" }, "true", { controlPath: "none", sudo: true });
	};
	await expect(run(`${SUDO_STARTED}\npam: authentication failure\n`)).resolves.toEqual({
		code: 1,
		stdout: "",
		stderr: "pam: authentication failure\n",
	});
	await expect(run("sudo: 1 incorrect password attempt\n")).resolves.toMatchObject({
		sudoRejected: true,
	});
});

test("sudo password probe re-prompts only when sudo refuses", async () => {
	const host = { host: "node.invalid", user: "user" };
	runBinary.mockResolvedValue({ code: 0, stdout: "", stderr: "" });
	await expect(probeSudoPassword(host, "none", "right", "login")).resolves.toBe(true);

	const validate = validatorFor("sudo", host, "none", undefined, false, "login");
	runBinary.mockResolvedValue({
		code: 1,
		stdout: "",
		stderr: "sudo: 1 incorrect password attempt\n",
	});
	await expect(validate("wrong")).resolves.toBe(false);

	// A connection failure is not a wrong password; defer to the real run.
	runBinary.mockResolvedValue({ code: 255, stdout: "", stderr: "Connection refused\n" });
	await expect(validate("anything")).resolves.toBe(true);
});
