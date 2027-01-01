import { describe, expect, test } from "bun:test";
import { UserMessageComponent } from "@xynogen/pix-pretty/tui";
import { nativeMethodKey } from "@xynogen/pix-runtime/patch";
import { bubble, patchUserMessage } from "../src/user-bubble.ts";

const plain = (row: string) => row.replace(/\x1b\]133;[ABC]\x07|\x1b\[[0-9;]*m/g, "");
/** Stands in for Markdown: one row, filled to the asked width. */
const body = (width: number) => ["x".repeat(width)];

describe("bubble", () => {
	test.each([
		["a short message fits its text", "hello", 12],
		["a long message stops at 70%", "a".repeat(200), 70],
		["the longest line sets the width", "hi\nlonger line", 18],
	])("%s", (_name, text, outer) => {
		const rows = bubble(body, text, 100, (s) => s).map(plain);
		const gap = " ".repeat(100 - outer - 2);
		expect(rows).toEqual([
			"",
			`${gap}╭${"─".repeat(outer - 2)}┐`,
			`${gap}│ ${"x".repeat(outer - 7)}    │`,
			`${gap}╰${"─".repeat(outer - 2)}╯`,
			"",
		]);
	});
});

test("a reload replaces the wrapper instead of stacking it", () => {
	const native = UserMessageComponent.prototype.render;
	const pi = { on() {} } as never;
	patchUserMessage(pi);
	patchUserMessage(pi);
	expect(Reflect.get(UserMessageComponent.prototype, nativeMethodKey("render"))).toBe(native);
});
