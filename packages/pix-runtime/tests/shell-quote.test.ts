import { expect, test } from "bun:test";
import { shellQuote } from "../src/shell-quote.ts";

test("shellQuote wraps the value and escapes embedded single quotes", () => {
	expect(shellQuote("a'b")).toBe(`'a'\\''b'`);
	expect(shellQuote("")).toBe("''");
	expect(shellQuote("$x `y`")).toBe("'$x `y`'");
});
