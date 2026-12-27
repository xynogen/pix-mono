import type { ExtensionAPI } from "@xynogen/pix-runtime/host";
import { once } from "@xynogen/pix-runtime/once";
import { setPiSettings } from "@xynogen/pix-runtime/pi-settings";
import { hostSupports } from "@xynogen/pix-runtime/platform";
import registerWelcome from "./welcome.ts";

export default function (pi: ExtensionAPI): void {
	// Terminal-only: an RPC client shows none of it.
	if (!hostSupports({ terminal: true })) return;
	once(pi, "pix-welcome", () => {
		// The pix banner replaces Pi's startup header. Keep that for the next load.
		try {
			// An explicit user value wins; Pi reads quietStartup before extensions run.
			setPiSettings({ quietStartup: true }, { onlyMissing: true });
		} catch (error) {
			console.warn(`pix-welcome: could not set quietStartup: ${(error as Error).message}`);
		}
		registerWelcome(pi);
	});
}
