/**
 * chip-editor.test.ts — clipboard-image capture and chip expansion in the
 * questionnaire freeform editor. Chip rendering is tested in pix-pretty.
 */

import { describe, expect, test } from "bun:test";
import {
	type EditorTheme,
	KeybindingsManager,
	type TUI,
	TUI_KEYBINDINGS,
} from "@earendil-works/pi-tui";
import { ChipEditor } from "../src/chip-editor.ts";

const stubTui = { requestRender: () => {}, terminal: { rows: 40, cols: 100 } } as unknown as TUI;
const stubTheme: EditorTheme = {
	borderColor: (s: string) => s,
	selectList: {
		selectedPrefix: (s: string) => s,
		selectedText: (s: string) => s,
		description: (s: string) => s,
		scrollInfo: (s: string) => s,
		noMatch: (s: string) => s,
	},
};

// ── ChipEditor clipboard-image keybinding ─────────────────────────────

describe("ChipEditor paste-image key routing", () => {
	// Runtime app manager = TUI defaults + the paste-image binding Pi merges in.
	const appKb = () =>
		new KeybindingsManager({
			...TUI_KEYBINDINGS,
			"app.clipboard.pasteImage": { defaultKeys: "ctrl+v", description: "Paste image" },
		});

	test("constructs headlessly with an app keybindings manager", () => {
		const ed = new ChipEditor(stubTui, stubTheme, appKb());
		ed.handleInput("a");
		expect(ed.getText()).toBe("a");
	});

	test("a non-paste-image key is typed as ordinary text", () => {
		const ed = new ChipEditor(stubTui, stubTheme, appKb());
		ed.handleInput("x");
		ed.handleInput("y");
		expect(ed.getText()).toBe("xy");
	});

	test("Ctrl+V with an empty clipboard falls through to the base editor", () => {
		// Inject an empty-clipboard reader so the precondition is guaranteed, not
		// dependent on the real system clipboard (which leaks across concurrent
		// tests). No image → the key is not consumed; the base editor handles it,
		// leaving the buffer unchanged.
		const emptyClipboard = () => null;
		const ed = new ChipEditor(stubTui, stubTheme, appKb(), emptyClipboard);
		const before = ed.getText();
		ed.handleInput("\x16");
		expect(ed.getText()).toBe(before);
	});

	test("Ctrl+V with a clipboard image inserts the path as a paste chip", () => {
		// Inject a reader that returns a path so the image-hit branch is exercised
		// deterministically (the real clipboard can't be seeded from a unit test).
		// The path is collapsed into a `[paste #N …]` marker (the chip behavior),
		// so assert the buffer changed into a marker rather than the raw path.
		const ed = new ChipEditor(stubTui, stubTheme, appKb(), () => "/tmp/pix-clip.png");
		ed.handleInput("\x16");
		// Exact marker: proves the path collapsed into a chip AND the cursor landed
		// after it (the trailing-space branch of insertTextAtCursor).
		expect(ed.getText()).toBe("[paste #1 17 chars] ");
	});

	test("without a keybindings manager, Ctrl+V is never treated as paste-image", () => {
		// A stub reader that would inject if called proves the guard short-circuits
		// before touching the clipboard when there is no keybindings manager.
		const ed = new ChipEditor(stubTui, stubTheme, undefined, () => "/tmp/should-not-be-read.png");
		const before = ed.getText();
		ed.handleInput("\x16");
		expect(ed.getText()).toBe(before);
	});
});

describe("ChipEditor paste chips", () => {
	test("an image path collapses to a chip and expands inside <paste>", () => {
		const ed = new ChipEditor(stubTui, stubTheme);
		ed.insertTextAtCursor("/tmp/shot.png");
		expect(ed.getText()).toBe("[paste #1 13 chars] ");
		expect(ed.getExpandedText()).toBe("<paste>/tmp/shot.png</paste> ");
	});
});
