import { builtinToolContext } from "@xynogen/pix-pretty/context";
import {
	createBashToolDefinition,
	createBashTool as createBashToolFallback,
	type ExtensionAPI,
} from "@xynogen/pix-runtime/host";
import { once } from "@xynogen/pix-runtime/once";
import { registerBashTool } from "./bash.ts";

export default function pixBashExtension(pi: ExtensionAPI): void {
	once(pi, "pix-bash", () => {
		const createBashTool = createBashToolDefinition ?? createBashToolFallback;
		if (!createBashTool) return;
		registerBashTool(pi, createBashTool, builtinToolContext());
	});
}
