/** panel-theme.ts — the one theme mapping for the MCP panels. */

export interface McpPopupTheme {
	fg(color: string, text: string): string;
	bg(color: string, text: string): string;
	bold?(text: string): string;
}

type Style = (text: string) => string;

export interface PanelTheme {
	border: Style;
	title: Style;
	selected: Style;
	hint: Style;
	success: Style;
	warning: Style;
	muted: Style;
	error: Style;
	description: Style;
}

// Only direct callers (tests) land here: ctx.ui.custom always passes the host theme.
// Plain text, so no palette of our own drifts from the theme.
export const FALLBACK_POPUP_THEME: McpPopupTheme = {
	fg: (_color, text) => text,
	bg: (_color, text) => text,
	bold: (text) => text,
};

export function createPanelTheme(theme: McpPopupTheme): PanelTheme {
	return {
		border: (text) => theme.fg("accent", text),
		title: (text) => theme.fg("accent", theme.bold?.(text) ?? text),
		selected: (text) => theme.fg("accent", text),
		hint: (text) => theme.fg("muted", text),
		success: (text) => theme.fg("success", text),
		warning: (text) => theme.fg("warning", text),
		muted: (text) => theme.fg("muted", text),
		error: (text) => theme.fg("error", text),
		description: (text) => theme.fg("dim", text),
	};
}

export function fg(style: Style, text: string): string {
	return style(text);
}
