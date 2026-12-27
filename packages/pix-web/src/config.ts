import {
	config,
	onConfigChange,
	type PixRuntime,
	pixRuntime,
	saveSection,
} from "@xynogen/pix-runtime/config";
import { fetchSection, type WebConfig } from "@xynogen/pix-runtime/sections";

export type FetchConfig = WebConfig;
export function saveFetchConfig(
	value: FetchConfig,
	runtime: PixRuntime = pixRuntime(),
): Promise<void> {
	return saveSection(fetchSection, "fetch", value, runtime);
}
/** The `providers` argument for a run: "auto" means no explicit choice. */
export function configuredProvider({ provider }: WebConfig): string[] | undefined {
	return provider === "auto" ? undefined : [provider];
}
export const fetchConfig = { ...config(fetchSection) };
onConfigChange(() => Object.assign(fetchConfig, config(fetchSection)), { paths: ["fetch.*"] });
