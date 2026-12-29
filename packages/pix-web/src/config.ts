import {
	config,
	onConfigChange,
	type PixRuntime,
	pixRuntime,
	saveSection,
} from "@xynogen/pix-runtime/config";
import { fetchSection, type WebConfig } from "@xynogen/pix-runtime/sections";
import { Type } from "typebox";

type FetchConfig = WebConfig;
export function saveFetchConfig(
	value: FetchConfig,
	runtime: PixRuntime = pixRuntime(),
): Promise<void> {
	return saveSection(fetchSection, "fetch", value, runtime);
}
/** The optional per-call field of both `web` actions. */
export const modelField = Type.Optional(
	Type.String({
		description: "9router model for this call only. Omit to use the user's setting.",
	}),
);
/**
 * The `providers` argument for a run: "auto" means no explicit choice. A per-call
 * model is a 9router model, so it runs on 9router only, without a fallback that
 * would ignore it, and never overrides another provider the user selected.
 */
export function configuredProvider({ provider }: WebConfig, model?: string): string[] | undefined {
	if (!model) return provider === "auto" ? undefined : [provider];
	if (provider !== "auto" && provider !== "9router") {
		throw new Error(`model needs the 9router provider, but '${provider}' is selected`);
	}
	return ["9router"];
}
export const fetchConfig = { ...config(fetchSection) };
onConfigChange(() => Object.assign(fetchConfig, config(fetchSection)), { paths: ["fetch.*"] });
