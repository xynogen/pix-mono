import { homeDir } from "@xynogen/pix-runtime/paths";
import { type FffState, fffState } from "../fff.ts";
import { Text } from "../tui.ts";
import type { TextComponentCtor } from "../types.ts";
import { linkedShortPath, viewportTextConstructor } from "../utils.ts";

// ── Shared context passed to each tool registrar ───────────────────────

export interface ToolContext {
	/** Current working directory */
	cwd: string;
	/** Shorten a path for display */
	sp: (p: string) => string;
	/** Text component constructor */
	TextComponent: TextComponentCtor;
	/** FFF state (shared across tools) */
	fffState: FffState;
	/** Optional terminal-width override — used by tests to avoid process-global mutation. */
	terminalWidth?: () => number;
}

/** The context every built-in tool wrapper registers with, rooted at the process cwd. */
export function builtinToolContext(): ToolContext {
	const cwd = process.cwd();
	const home = homeDir();
	return {
		cwd,
		sp: (p: string) => linkedShortPath(cwd, home, p),
		TextComponent: viewportTextConstructor(Text),
		fffState,
	};
}
