import { config, onConfigChange, type PixRuntime, pixRuntime } from "@xynogen/pix-runtime/config";
import { searchSection, type WebConfig } from "@xynogen/pix-runtime/sections";
import { saveWebSection } from "./config.ts";

export type SearchConfig = WebConfig;
export function loadSearchConfig(runtime: PixRuntime = pixRuntime()): SearchConfig {
	return { ...runtime.get(searchSection) };
}
export function saveSearchConfig(
	value: SearchConfig,
	runtime: PixRuntime = pixRuntime(),
): Promise<void> {
	return saveWebSection(searchSection, "search", value, runtime);
}
export const searchConfig = { ...config(searchSection) };
onConfigChange(() => Object.assign(searchConfig, config(searchSection)), { paths: ["search.*"] });
