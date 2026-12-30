import { builtinToolContext } from "@xynogen/pix-pretty/context";
import { fffDestroy, fffEnsureFinder, fffState, getPiPrettyFffDir } from "@xynogen/pix-pretty/fff";
import { showTransientMessage } from "@xynogen/pix-pretty/transient-error";
import type { OptionalFffModule } from "@xynogen/pix-pretty/types";
import { getErrorMessage } from "@xynogen/pix-runtime/errors";
import { mkdirSync } from "@xynogen/pix-runtime/fs";
import {
	createGrepToolDefinition,
	createGrepTool as createGrepToolFallback,
	type ExtensionAPI,
	type ExtensionContext,
} from "@xynogen/pix-runtime/host";
import { once } from "@xynogen/pix-runtime/once";
import { isHomeOrFsRoot } from "@xynogen/pix-runtime/paths";
import { registerGrepTool } from "./grep.ts";

export default function pixGrepExtension(pi: ExtensionAPI): void {
	once(pi, "pix-grep", () => {
		const createGrepTool = createGrepToolDefinition ?? createGrepToolFallback;
		if (!createGrepTool) return;

		// ── FFF init ────────────────────────────────────────────────────────
		// pix-grep owns the FFF session lifecycle. pix-find shares the same
		// fffState singleton (module-level in pix-pretty/fff.ts) so both tools
		// benefit from a single finder instance without double-initializing.

		try {
			fffState.module = require("@ff-labs/fff-node") as OptionalFffModule;
			fffState.dbDir = getPiPrettyFffDir();
			try {
				mkdirSync(fffState.dbDir, { recursive: true });
			} catch {}
		} catch {
			/* fff-node not installed — grep falls back to SDK ripgrep */
		}

		pi.on("session_start", (_event: unknown, ctx: ExtensionContext) => {
			// Load-time init above is the only attempt; fffDestroy() keeps module and dbDir.
			// FFF refuses home/root; find lists one level there and grep uses ripgrep.
			if (!fffState.module || isHomeOrFsRoot(ctx.cwd)) return;

			// Not awaited: a big tree scans for seconds. grep/find use their fallback meanwhile.
			const ui = ctx.ui;
			void fffEnsureFinder(ctx.cwd)
				.then(() => {
					if (fffState.partialIndex && ui) {
						showTransientMessage(
							ui,
							"FFF: scan timed out — using partial index. Run /fff-rescan when ready.",
							"warning",
						);
					}
				})
				.catch((error: unknown) => {
					if (ui) showTransientMessage(ui, `FFF init failed: ${getErrorMessage(error)}`, "error");
				});
		});

		pi.on("session_shutdown", async () => {
			fffDestroy();
		});

		registerGrepTool(pi, createGrepTool, builtinToolContext());
	});
}
