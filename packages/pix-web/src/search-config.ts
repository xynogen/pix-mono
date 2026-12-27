import {
	config,
	onConfigChange,
	type PixRuntime,
	pixRuntime,
	saveSection,
} from "@xynogen/pix-runtime/config";
import { searchSection, type WebConfig } from "@xynogen/pix-runtime/sections";

export type SearchConfig = WebConfig;
export function saveSearchConfig(
	value: SearchConfig,
	runtime: PixRuntime = pixRuntime(),
): Promise<void> {
	return saveSection(searchSection, "search", value, runtime);
}
export const searchConfig = { ...config(searchSection) };
onConfigChange(() => Object.assign(searchConfig, config(searchSection)), { paths: ["search.*"] });
