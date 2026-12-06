export { type CollapseConfig, collapseSection } from "./collapse.ts";
export { type CompactionConfig, compactionSection } from "./compaction.ts";
export { type EditConfig, editSection } from "./edit.ts";
export {
	type GateConfig,
	type GateRuleConfig,
	type GateSeverity,
	gateSection,
} from "./gate.ts";
export { type IoConfig, ioSection } from "./io.ts";
export {
	type CavemanLevel,
	type OptimizerConfig,
	optimizerSection,
	type PonytailLevel,
	type SteLevel,
	type Toggle,
} from "./optimizer.ts";
export {
	type DiffConfig,
	type IconMode,
	type LsStyle,
	type PrettyConfig,
	prettySection,
	type RenderSize,
} from "./pretty.ts";

import { collapseSection } from "./collapse.ts";
import { compactionSection } from "./compaction.ts";
import { editSection } from "./edit.ts";
import { gateSection } from "./gate.ts";
import { ioSection } from "./io.ts";
import { optimizerSection } from "./optimizer.ts";
import { prettySection } from "./pretty.ts";

export {
	type ExtensionsConfig,
	extensionsSection,
	fetchSection,
	type NotifyConfig,
	notifySection,
	searchSection,
	type ToolboxConfig,
	toolboxSection,
	type VoiceConfig,
	voiceSection,
	type WebConfig,
} from "./services.ts";

import {
	extensionsSection,
	fetchSection,
	notifySection,
	searchSection,
	toolboxSection,
	voiceSection,
} from "./services.ts";

/** All built-in sections, in stable registration order. */
export const builtinSections = [
	collapseSection,
	prettySection,
	ioSection,
	optimizerSection,
	gateSection,
	compactionSection,
	editSection,
	fetchSection,
	searchSection,
	voiceSection,
	notifySection,
	toolboxSection,
	extensionsSection,
] as const;
