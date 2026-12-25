/** Single-key pickers on the prompt editor (`@` files, `$` skills). */

import { getErrorMessage } from "@xynogen/pix-runtime/errors";
import type { ExtensionContext } from "@xynogen/pix-runtime/host";
import { showTransientMessage } from "./transient-error.ts";
import { CustomEditor, type TUI } from "./tui.ts";

export interface EditorTrigger {
	key: string;
	/** Names the picker in the failure message: `<label> picker failed: …`. */
	label: string;
	/** Open the picker. Resolves to the text to insert, or null to keep the typed key. */
	open: () => Promise<string | null>;
}

/** A trigger counts only at the beginning of a line or after whitespace. */
export function atTokenStart(before: string): boolean {
	return before === "" || /\s$/.test(before);
}

/** Add a trigger to an editor without replacing its paste state or rendering. */
export function attachEditorTrigger(
	editor: CustomEditor,
	tui: TUI,
	{ key, label, open }: EditorTrigger,
	onError: (message: string) => void,
): void {
	const handleInput = editor.handleInput.bind(editor);
	let inPaste = false;
	const run = async () => {
		try {
			editor.insertTextAtCursor((await open()) ?? key);
		} catch (error) {
			editor.insertTextAtCursor(key);
			onError(`${label} picker failed: ${getErrorMessage(error)}`);
		} finally {
			tui.requestRender();
		}
	};
	editor.handleInput = (data: string) => {
		// Bracketed paste can arrive in separate chunks; a pasted key is not a shortcut.
		for (const marker of data.matchAll(/\x1b\[(200|201)~/g)) inPaste = marker[1] === "200";
		if (!inPaste && data === key) {
			const cursor = editor.getCursor();
			const line = editor.getLines()[cursor.line] ?? "";
			if (atTokenStart(line.slice(0, cursor.col))) {
				void run();
				return;
			}
		}
		handleInput(data);
	};
}

/** Wrap the current editor factory so the new editor carries the trigger. */
export function installEditorTrigger(
	ui: ExtensionContext["ui"],
	owner: string,
	trigger: EditorTrigger,
): void {
	const previous = ui.getEditorComponent();
	ui.setEditorComponent((tui, theme, kb) => {
		const editor = previous?.(tui, theme, kb) ?? new CustomEditor(tui, theme, kb);
		// ponytail: cursor access requires CustomEditor. Keep other editors intact;
		// add a public cursor adapter if a non-CustomEditor integration is needed.
		if (editor instanceof CustomEditor) {
			attachEditorTrigger(editor, tui, trigger, (message) =>
				showTransientMessage(ui, message, "error"),
			);
		} else {
			showTransientMessage(
				ui,
				`${owner}: ${trigger.key} picker requires a CustomEditor; existing editor kept.`,
				"warning",
			);
		}
		return editor;
	});
}
