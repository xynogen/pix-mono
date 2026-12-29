import { expect, test } from "bun:test";
import { intentLine } from "../src/shell-tool.ts";

test("an intent is one short line, and anything else is empty", () => {
	expect(intentLine(" run\n  the tests ")).toBe("run the tests");
	expect(intentLine("x".repeat(200))).toHaveLength(120);
	expect(intentLine(undefined)).toBe("");
	expect(intentLine(7)).toBe("");
});
