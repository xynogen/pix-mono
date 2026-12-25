import { builtinToolContext } from "@xynogen/pix-pretty/context";
import { attachResizeListener, trackInvalidator } from "@xynogen/pix-pretty/resize";
import { initHashline } from "@xynogen/pix-runtime/hashline";
import {
	createEditToolDefinition,
	createEditTool as createEditToolFallback,
	type ExtensionAPI,
} from "@xynogen/pix-runtime/host";
import { once } from "@xynogen/pix-runtime/once";
import { registerEditTool } from "./edit.ts";

export default async function pixEditExtension(pi: ExtensionAPI): Promise<void> {
	await initHashline();
	once(pi, "pix-edit", () => {
		const createEditTool = createEditToolDefinition ?? createEditToolFallback;
		if (!createEditTool) return;
		attachResizeListener();
		registerEditTool(pi, createEditTool, builtinToolContext(), trackInvalidator);
	});
}
