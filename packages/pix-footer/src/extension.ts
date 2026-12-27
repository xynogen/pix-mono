import type { ExtensionAPI } from "@xynogen/pix-runtime/host";
import { once } from "@xynogen/pix-runtime/once";
import { hostSupports } from "@xynogen/pix-runtime/platform";
import registerFooter from "./footer.ts";

export default function (pi: ExtensionAPI): void {
	// Terminal-only: an RPC client shows none of it.
	if (!hostSupports({ terminal: true })) return;
	once(pi, "pix-footer", () => registerFooter(pi));
}
