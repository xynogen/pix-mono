import { builtinToolContext } from "@xynogen/pix-pretty/context";
import { initHashline } from "@xynogen/pix-runtime/hashline";
import {
	createReadToolDefinition,
	createReadTool as createReadToolFallback,
	type ExtensionAPI,
} from "@xynogen/pix-runtime/host";
import { once } from "@xynogen/pix-runtime/once";
import { registerReadTool } from "./read.ts";

export default async function pixReadExtension(pi: ExtensionAPI): Promise<void> {
	await initHashline();
	once(pi, "pix-read", () => {
		const createReadTool = createReadToolDefinition ?? createReadToolFallback;
		if (!createReadTool) return;
		registerReadTool(pi, createReadTool, builtinToolContext());
	});
}
