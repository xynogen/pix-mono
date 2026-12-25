import { expect, test } from "bun:test";
import { gatedCommandOutput, gatedRejectionFields } from "@xynogen/pix-pretty/shell-tool";

test("gatedCommandOutput keeps model labels out of the card body", () => {
	const out = gatedCommandOutput(
		{ stdout: "a\r\n", stderr: "b", code: 2 },
		"Exit code: 2",
		"[stderr]\nb",
	);
	expect(out.content[0]?.text).toBe("Exit code: 2\n\n[stderr]\nb");
	expect(out.fields).toMatchObject({
		outcome: "error",
		errorKind: "exit-code",
		_render: "a\n\nb",
		truncated: false,
	});
	expect(out.isError).toBe(true);
});

test("gatedCommandOutput marks empty success and truncation", () => {
	const empty = gatedCommandOutput({ stdout: "", stderr: "", code: 0 }, "h");
	expect(empty.content[0]?.text).toBe("h\n\n(no output)");
	expect(empty.fields).not.toHaveProperty("errorKind");
	const long = gatedCommandOutput({ stdout: "x\n".repeat(3000), stderr: "", code: 0 }, "h");
	expect(long.fields.truncated).toBe(true);
	expect(long.content[0]?.text).toContain("[Output truncated to 2000 lines / 50KB]");
});

test("gatedRejectionFields shows stderr", () => {
	expect(gatedRejectionFields(1, "no\r\n")).toMatchObject({ exitCode: 1, lineCount: 1 });
});
