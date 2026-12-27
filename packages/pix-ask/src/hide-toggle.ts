/**
 * hide-toggle.ts — alt+h hides the questionnaire so the user can read the
 * transcript behind it. The interaction stays open.
 */

import {
	isKeyRelease,
	isKeyRepeat,
	Key,
	matchesKey,
	type OverlayHandle,
} from "@xynogen/pix-pretty/tui";
import type { ExtensionContext } from "@xynogen/pix-runtime/host";

// Not ctrl+h: many terminals send it as backspace, which the filter needs.
const TOGGLE_KEY = Key.alt("h");
export const TOGGLE_LABEL = "alt+h";
const WIDGET_KEY = "ask_user-hidden";

type ToggleUI = Pick<ExtensionContext["ui"], "onTerminalInput" | "setWidget">;

/**
 * Returns the overlay's `onHandle` and the cleanup to run when the dialog ends.
 * A hidden overlay has no focus, so the key is read from raw terminal input.
 */
export function createHideToggle(ui: ToggleUI) {
	let stop: (() => void) | undefined;
	return {
		onHandle(handle: OverlayHandle): void {
			stop = ui.onTerminalInput((data) => {
				if (!matchesKey(data, TOGGLE_KEY)) return undefined;
				// The Kitty protocol also reports repeat and release; act on the press only.
				if (!isKeyRelease(data) && !isKeyRepeat(data)) {
					const hidden = !handle.isHidden();
					handle.setHidden(hidden);
					ui.setWidget(
						WIDGET_KEY,
						hidden ? [`Question hidden — ${TOGGLE_LABEL} to show it`] : undefined,
					);
				}
				return { consume: true };
			});
		},
		dispose(): void {
			if (!stop) return;
			stop();
			stop = undefined;
			ui.setWidget(WIDGET_KEY, undefined);
		},
	};
}
