/**
 * chip-editor — the questionnaire's freeform Editor. Chips come from
 * pix-pretty, so pastes look and expand like in the main Pi prompt.
 */

import { installChips } from "@xynogen/pix-pretty/chips";
import {
	Editor,
	type EditorTheme,
	type KeybindingsManager,
	type TUI,
} from "@xynogen/pix-pretty/tui";
import { readClipboardImageToFile } from "./clipboard-image.ts";

/** Editor with paste chips plus clipboard-image capture. */
export class ChipEditor extends Editor {
	private readonly keybindings?: KeybindingsManager;
	// Injectable so tests can force a deterministic clipboard state instead of
	// depending on the real system clipboard, which leaks across concurrent tests.
	private readonly readClipboardImage: () => string | null;

	constructor(
		tui: TUI,
		theme: EditorTheme,
		keybindings?: KeybindingsManager,
		readClipboardImage: () => string | null = readClipboardImageToFile,
	) {
		super(tui, theme);
		this.keybindings = keybindings;
		this.readClipboardImage = readClipboardImage;
		installChips(this);
	}

	/**
	 * Intercept the paste-image key for clipboard-image capture before the base
	 * Editor sees it. The questionnaire runs as an overlay, so Pi's app-level
	 * paste-image handler never fires here; we replicate it. The key is resolved
	 * through the app KeybindingsManager (honoring user remaps and Kitty
	 * encoding) rather than a raw byte compare. On an image hit we spill the
	 * bytes to a temp file and insert its path, which `insertTextAtCursor` turns
	 * into an image chip. No image (or no keybindings/tool) → fall through so the
	 * base Editor handles the key as ordinary input / text paste.
	 */
	override handleInput(data: string): void {
		// "app.clipboard.pasteImage" is type-checked via pi-coding-agent's
		// declaration merge onto pi-tui's Keybindings interface. If pix-ask ever
		// drops the pi-coding-agent dep, this key silently becomes a type error.
		if (this.keybindings?.matches(data, "app.clipboard.pasteImage")) {
			const filePath = this.readClipboardImage();
			if (filePath) {
				this.insertTextAtCursor(filePath);
				return;
			}
		}
		super.handleInput(data);
	}
}
