import { describe, expect, it } from "bun:test";
import { reopenAfterResets } from "../src/ansi.ts";

describe("reopenAfterResets", () => {
	it("re-opens after every reset form", () => {
		for (const reset of ["\x1b[m", "\x1b[0m", "\x1b[0;1m", "\x1b[49m"])
			expect(reopenAfterResets(reset, "<BG>")).toBe(`${reset}<BG>`);
	});

	it("does not read a 256-color or RGB argument as a reset", () => {
		for (const color of ["\x1b[38;5;49m", "\x1b[48;2;0;0;49m"])
			expect(reopenAfterResets(color, "<BG>", "<FG>")).toBe(color);
	});
});
