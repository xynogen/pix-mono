import { describe, expect, test } from "bun:test";
import { scriptIntent } from "../src/codemode.ts";

describe("scriptIntent", () => {
	test.each([
		["// Count the tests\nreturn 1", "Count the tests"],
		['// @options: {"timeout_ms": 1}\n// Count the tests\nreturn 1', "Count the tests"],
		["\n  //   Count   \nreturn 1", "Count"],
		['// @options: {"timeout_ms": 1}\nreturn 1', ""],
		["return 1 // trailing", ""],
		["//\nreturn 1", ""],
		[undefined, ""],
	])("%j", (code, intent) => {
		expect(scriptIntent(code)).toBe(intent);
	});
});
