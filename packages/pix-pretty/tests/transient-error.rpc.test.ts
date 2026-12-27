import { expect, test } from "bun:test";
import { showTransientMessage } from "../src/transient-error.ts";

test("a host that ignores widgets still gets warnings and errors, not info", () => {
	const seen: string[] = [];
	const ui = { setWidget: () => {}, notify: (text: string) => seen.push(text) };
	showTransientMessage(ui, "boom", "error");
	showTransientMessage(ui, "careful", "warning");
	showTransientMessage(ui, "saved", "info");
	expect(seen).toEqual(["boom", "careful"]);
});
