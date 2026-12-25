import { builtinToolContext } from "@xynogen/pix-pretty/context";
import { attachResizeListener, trackInvalidator } from "@xynogen/pix-pretty/resize";
import {
	createWriteToolDefinition,
	createWriteTool as createWriteToolFallback,
	type ExtensionAPI,
} from "@xynogen/pix-runtime/host";
import { once } from "@xynogen/pix-runtime/once";
import { registerWriteTool } from "./write.ts";

export default function pixWriteExtension(pi: ExtensionAPI): void {
	once(pi, "pix-write", () => {
		const createWriteTool = createWriteToolDefinition ?? createWriteToolFallback;
		if (!createWriteTool) return;
		attachResizeListener();
		registerWriteTool(pi, createWriteTool, builtinToolContext(), trackInvalidator);
	});
}
