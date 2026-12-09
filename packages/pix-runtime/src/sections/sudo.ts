import { boolOrDefault, defineSection, isPlainObject } from "../schema.ts";

export interface SudoConfig {
	/** Auto-deny an untouched sudo approval prompt after 60 seconds. */
	promptTimeoutEnabled: boolean;
}

const DEFAULTS: Readonly<SudoConfig> = {
	promptTimeoutEnabled: true,
};

export const sudoSection = defineSection<"sudo", SudoConfig>({
	key: "sudo",
	defaults: DEFAULTS,
	parse(raw) {
		if (!isPlainObject(raw)) return { ...DEFAULTS };
		return {
			promptTimeoutEnabled: boolOrDefault(raw.promptTimeoutEnabled, DEFAULTS.promptTimeoutEnabled),
		};
	},
});
