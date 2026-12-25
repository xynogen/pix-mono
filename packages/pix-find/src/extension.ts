import { builtinToolContext } from "@xynogen/pix-pretty/context";
import {
	createFindToolDefinition,
	createFindTool as createFindToolFallback,
	type ExtensionAPI,
} from "@xynogen/pix-runtime/host";
import { once } from "@xynogen/pix-runtime/once";
import { registerFindTool } from "./find.ts";

export default function pixFindExtension(pi: ExtensionAPI): void {
	once(pi, "pix-find", () => {
		const createFindTool = createFindToolDefinition ?? createFindToolFallback;
		if (!createFindTool) return;
		registerFindTool(pi, createFindTool, builtinToolContext());
	});
}
