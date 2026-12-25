import { config, onConfigChange, type PixRuntime, pixRuntime } from "@xynogen/pix-runtime/config";
import { fetchSection, type searchSection, type WebConfig } from "@xynogen/pix-runtime/sections";

export type FetchConfig = WebConfig;
export function loadFetchConfig(runtime: PixRuntime = pixRuntime()): FetchConfig {
	return { ...runtime.get(fetchSection) };
}
/** Save a section; `update` swallows write errors, so check that the value took effect. */
export async function saveWebSection(
	section: typeof fetchSection | typeof searchSection,
	label: string,
	value: WebConfig,
	runtime: PixRuntime,
): Promise<void> {
	const change = await runtime.update(section, value);
	if (!change && JSON.stringify(runtime.get(section)) !== JSON.stringify(value))
		throw new Error(`Failed to save ${label} settings to pix.json`);
}
export function saveFetchConfig(
	value: FetchConfig,
	runtime: PixRuntime = pixRuntime(),
): Promise<void> {
	return saveWebSection(fetchSection, "fetch", value, runtime);
}
/** The `providers` argument for a run: "auto" means no explicit choice. */
export function configuredProvider({ provider }: WebConfig): string[] | undefined {
	return provider === "auto" ? undefined : [provider];
}
export const fetchConfig = { ...config(fetchSection) };
onConfigChange(() => Object.assign(fetchConfig, config(fetchSection)), { paths: ["fetch.*"] });
