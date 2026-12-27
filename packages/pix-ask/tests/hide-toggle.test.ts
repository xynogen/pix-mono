import { expect, test } from "bun:test";
import { createHideToggle } from "../src/hide-toggle.ts";

const ALT_H = "\u001bh";

test("alt+h hides and shows the dialog, and dispose removes the listener", () => {
	let listener: ((data: string) => unknown) | undefined;
	let widget: string[] | undefined;
	let hidden = false;
	const toggle = createHideToggle({
		onTerminalInput: (handler) => {
			listener = handler;
			return () => {
				listener = undefined;
			};
		},
		setWidget: (_key: string, content: unknown) => {
			widget = content as string[] | undefined;
		},
	});
	toggle.onHandle({
		isHidden: () => hidden,
		setHidden: (value: boolean) => {
			hidden = value;
		},
	} as never);

	expect(listener?.("h")).toBeUndefined();
	expect(listener?.("\b")).toBeUndefined();
	expect(listener?.(ALT_H)).toEqual({ consume: true });
	expect(hidden).toBe(true);
	expect(widget?.[0]).toContain("alt+h");
	// Kitty release of the same key is consumed but does not toggle back.
	expect(listener?.("\u001b[104;3:3u")).toEqual({ consume: true });
	expect(hidden).toBe(true);
	listener?.(ALT_H);
	expect(hidden).toBe(false);
	expect(widget).toBeUndefined();

	listener?.(ALT_H);
	toggle.dispose();
	expect(listener).toBeUndefined();
	expect(widget).toBeUndefined();
});
