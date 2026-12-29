import {
	config,
	onConfigChange,
	type PixRuntime,
	pixRuntime,
	saveSection,
} from "@xynogen/pix-runtime/config";
import { type VoiceConfig, voiceSection } from "@xynogen/pix-runtime/sections";
import { Type } from "typebox";
import { resolveProvider, type VoiceKind } from "./providers.ts";

export type { VoiceConfig };

/** Normalize a typed language. Reject text that is not a language code. */
export function parseLanguage(value: string): string {
	const code = value.trim().toLowerCase();
	if (!code || code === "auto") return "auto";
	if (!/^[a-z]{2,3}(-[a-z0-9]{2,4})?$/.test(code))
		throw new Error(
			`"${value}" is not a language code. Use a code like en, id, or pt-br, or auto.`,
		);
	return code;
}

export function voiceModel(
	kind: "stt" | "tts",
	provider: { id: string; defaultModel: string },
): string {
	if (provider.id !== "9router") return provider.defaultModel;
	return kind === "stt" ? voiceConfig.sttNineRouterModel : voiceConfig.ttsNineRouterModel;
}

/** The optional per-call field of `speak` and `transcribe`. */
export const modelField = Type.Optional(
	Type.String({ description: "9router model for this call only. Omit to use the user's setting." }),
);

/**
 * Provider and model for one call. A per-call model is a 9router model, so it
 * runs on 9router only and never overrides another provider the user selected.
 */
export function resolveCall<K extends VoiceKind>(kind: K, selected: string, model?: string) {
	if (model && selected !== "auto" && selected !== "9router") {
		throw new Error(`model needs the 9router provider, but '${selected}' is selected`);
	}
	const provider = resolveProvider(kind, model ? "9router" : selected);
	return { provider, model: model || voiceModel(kind, provider) };
}

export function saveConfig(value: VoiceConfig, runtime: PixRuntime = pixRuntime()): Promise<void> {
	return saveSection(voiceSection, "voice", value, runtime);
}

export const voiceConfig = { ...config(voiceSection) };
onConfigChange(() => Object.assign(voiceConfig, config(voiceSection)), { paths: ["voice.*"] });
