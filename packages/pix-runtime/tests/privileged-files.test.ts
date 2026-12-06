import { describe, expect, it } from "bun:test";
import { mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runBinary } from "@xynogen/pix-runtime/exec";
import { type PrivilegedRunner, privilegedFile } from "@xynogen/pix-runtime/privileged-files";

// The root scripts are plain POSIX sh reading the file as stdin; running them as the
// current user exercises the same code path sudo/ssh would, without needing root.
const sh: PrivilegedRunner = async (script, input) => {
	const result = await runBinary("sh", ["-c", script], { input: input ?? "" });
	return { code: result.code ?? 1, stdout: result.stdout, stderr: result.stderr };
};

const dir = mkdtempSync(join(tmpdir(), "pix-privileged-"));
const file = join(dir, "app.conf");
writeFileSync(file, "port = 80\nhost = a\nmode = dev\n");
process.on("exit", () => rmSync(dir, { recursive: true, force: true }));

// Windows usually has no POSIX sh; these scripts only run where it exists.
describe.skipIf(Bun.which("sh") === null)("privilegedFile", () => {
	it("reads with hash anchors, then applies a hashline edit", async () => {
		const read = await privilegedFile("read", file, {}, sh);
		const line = read.split("\n").find((row) => row.includes("host = a"));
		expect(line).toMatch(/^2#[0-9A-F]{3}\|host = a$/);
		const pos = line?.split("|")[0] ?? "";
		const out = await privilegedFile(
			"edit",
			file,
			{ edits: [{ op: "replace", pos, lines: ["host = b"] }] },
			sh,
		);
		expect(out).toContain("Edited");
		expect(readFileSync(file, "utf8")).toBe("port = 80\nhost = b\nmode = dev\n");
	});

	it("accepts the exact-text fallback and refuses a stale anchor", async () => {
		await privilegedFile(
			"edit",
			file,
			{ edits: [{ oldText: "mode = dev", newText: "mode = prod" }] },
			sh,
		);
		expect(readFileSync(file, "utf8")).toContain("mode = prod");
		await expect(
			privilegedFile("edit", file, { edits: [{ op: "replace", pos: "2#000", lines: ["x"] }] }, sh),
		).rejects.toThrow();
	});

	it("writes a new file and rejects symlinks", async () => {
		const created = join(dir, "created.txt");
		await privilegedFile("write", created, { content: "hello\n" }, sh);
		expect(readFileSync(created, "utf8")).toBe("hello\n");
		const link = join(dir, "link.txt");
		symlinkSync(created, link);
		await expect(privilegedFile("read", link, {}, sh)).rejects.toThrow(/symlink/i);
	});
});
