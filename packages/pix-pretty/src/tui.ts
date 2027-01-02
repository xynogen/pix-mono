/**
 * tui.ts — the terminal UI surface for feature packages: pi-tui components and
 * helpers plus Pi's UI types. Named re-exports only, so the host's classes keep
 * their identity. Non-UI Pi API lives in `@xynogen/pix-runtime/host`.
 */

export type {
	ThemeColor,
	ToolRenderers,
	ToolRenderResultOptions,
} from "@earendil-works/pi-coding-agent";
export {
	AssistantMessageComponent,
	CustomEditor,
	getMarkdownTheme,
	InteractiveMode,
	Theme,
	UserMessageComponent,
} from "@earendil-works/pi-coding-agent";
export type {
	Component,
	EditorTheme,
	KeybindingsManager,
	KeyId,
	MarkdownTheme,
	OverlayHandle,
	SelectItem,
	TextStyle,
	TUI,
} from "@earendil-works/pi-tui";
export {
	Box,
	Container,
	decodeKittyPrintable,
	deleteAllKittyImages,
	Editor,
	fuzzyFilter,
	getCapabilities,
	getCellDimensions,
	getImageDimensions,
	Image,
	Input,
	isKeyRelease,
	isKeyRepeat,
	isKittyProtocolActive,
	Key,
	Markdown,
	matchesKey,
	mixColors,
	parseColor,
	parseKey,
	SelectList,
	Spacer,
	sliceByColumn,
	stripTerminalSequences,
	Text,
	truncateToWidth,
	visibleWidth,
	wrapTextWithAnsi,
} from "@earendil-works/pi-tui";
