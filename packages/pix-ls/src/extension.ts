import { builtinToolContext } from "@xynogen/pix-pretty/context";
import {
	createLsToolDefinition,
	createLsTool as createLsToolFallback,
	type ExtensionAPI,
} from "@xynogen/pix-runtime/host";
import { once } from "@xynogen/pix-runtime/once";
import { registerLsTool } from "./ls.ts";

export default function pixLsExtension(pi: ExtensionAPI): void {
	once(pi, "pix-ls", () => {
		const createLsTool = createLsToolDefinition ?? createLsToolFallback;
		if (!createLsTool) return;
		registerLsTool(pi, createLsTool, builtinToolContext());
	});
}
