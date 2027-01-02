import {
	boolOrDefault,
	defineSection,
	enumOrDefault,
	isPlainObject,
	positiveNumberOrDefault,
} from "../schema.ts";

export type IconMode = "nerd" | "unicode" | "ascii";
export type LsStyle = "grid" | "tree";
export type RenderSize = number | `${number}%`;

export interface DiffConfig {
	splitMinWidth: number;
	splitMinCodeWidth: number;
}

export interface PrettyConfig {
	icons: IconMode;
	lsStyle: LsStyle;
	/** User messages as a right-aligned bubble; off keeps Pi's full-width block. */
	userBubble: boolean;
	maxRenderWidth: RenderSize;
	maxRenderHeight: RenderSize;
	maxPreviewLines: number;
	maxRenderLines: number;
	maxHighlightChars: number;
	cacheLimit: number;
	diff: DiffConfig;
	footer: Record<
		| "mode"
		| "cwd"
		| "git"
		| "context"
		| "model"
		| "thinking"
		| "score"
		| "statuses"
		| "tokens"
		| "cost"
		| "tps"
		| "system"
		| "clock"
		| "wrap",
		boolean
	>;
}

const ICON_MODES: readonly IconMode[] = ["nerd", "unicode", "ascii"];
const LS_STYLES: readonly LsStyle[] = ["grid", "tree"];

function renderSizeOr(value: unknown, fallback: RenderSize): RenderSize {
	if (typeof value === "number") return Number.isFinite(value) && value > 0 ? value : fallback;
	if (typeof value !== "string") return fallback;
	const match = value.match(/^(\d+(?:\.\d+)?)%$/);
	if (!match) return fallback;
	const percent = Number(match[1]);
	return percent > 0 && percent <= 100 ? (value as `${number}%`) : fallback;
}

const DEFAULTS: Readonly<PrettyConfig> = {
	icons: "nerd",
	lsStyle: "grid",
	userBubble: true,
	maxRenderWidth: "65%",
	maxRenderHeight: "80%",
	maxPreviewLines: 80,
	maxRenderLines: 150,
	maxHighlightChars: 80_000,
	cacheLimit: 128,
	diff: { splitMinWidth: 150, splitMinCodeWidth: 60 },
	footer: {
		mode: true,
		cwd: true,
		git: true,
		context: true,
		model: true,
		thinking: true,
		score: true,
		statuses: true,
		tokens: true,
		cost: true,
		tps: true,
		system: true,
		clock: true,
		wrap: false,
	},
};

export const prettySection = defineSection<"pretty", PrettyConfig>({
	key: "pretty",
	defaults: DEFAULTS,
	parse(raw) {
		if (!isPlainObject(raw)) return structuredClone(DEFAULTS);
		const rawDiff = isPlainObject(raw.diff) ? raw.diff : {};
		const rawFooter = isPlainObject(raw.footer) ? raw.footer : {};
		const footer = { ...DEFAULTS.footer };
		for (const key of Object.keys(footer) as (keyof typeof footer)[]) {
			footer[key] = boolOrDefault(rawFooter[key], DEFAULTS.footer[key]);
		}
		return {
			footer,
			icons: enumOrDefault(raw.icons, ICON_MODES, DEFAULTS.icons),
			lsStyle: enumOrDefault(raw.lsStyle, LS_STYLES, DEFAULTS.lsStyle),
			userBubble: boolOrDefault(raw.userBubble, DEFAULTS.userBubble),
			maxRenderWidth: renderSizeOr(raw.maxRenderWidth, DEFAULTS.maxRenderWidth),
			maxRenderHeight: renderSizeOr(raw.maxRenderHeight, DEFAULTS.maxRenderHeight),
			maxPreviewLines: positiveNumberOrDefault(raw.maxPreviewLines, DEFAULTS.maxPreviewLines),
			maxRenderLines: positiveNumberOrDefault(raw.maxRenderLines, DEFAULTS.maxRenderLines),
			maxHighlightChars: positiveNumberOrDefault(raw.maxHighlightChars, DEFAULTS.maxHighlightChars),
			cacheLimit: positiveNumberOrDefault(raw.cacheLimit, DEFAULTS.cacheLimit),
			diff: {
				splitMinWidth: positiveNumberOrDefault(rawDiff.splitMinWidth, DEFAULTS.diff.splitMinWidth),
				splitMinCodeWidth: positiveNumberOrDefault(
					rawDiff.splitMinCodeWidth,
					DEFAULTS.diff.splitMinCodeWidth,
				),
			},
		};
	},
});
