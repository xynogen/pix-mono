import { describe, expect, test } from "bun:test";
import { voiceSection } from "@xynogen/pix-runtime/sections";
import { createIsolatedRuntime } from "@xynogen/pix-runtime/testing";
import { parseLanguage, resolveCall, saveConfig, voiceConfig } from "../src/config.ts";
import { registerProvider } from "../src/providers.ts";

test("voice settings persist in unified config", async () => {
	const isolated = createIsolatedRuntime();
	try {
		const settings = { ...isolated.runtime.get(voiceSection) };
		expect(settings).toMatchObject({ sttProvider: "auto", ttsPlay: true, sttCleanup: "off" });
		settings.sttProvider = "groq";
		settings.sttNineRouterModel = "dg/nova-2";
		await saveConfig(settings, isolated.runtime);
		await isolated.runtime.reload();
		expect(isolated.runtime.get(voiceSection)).toMatchObject({
			sttProvider: "groq",
			sttNineRouterModel: "dg/nova-2",
		});
	} finally {
		isolated.cleanup();
	}
});

test("language validation accepts codes and rejects names", () => {
	expect(parseLanguage(" EN ")).toBe("en");
	expect(parseLanguage("pt-BR")).toBe("pt-br");
	expect(parseLanguage("")).toBe("auto");
	expect(() => parseLanguage("English")).toThrow(/not a language code/);
});

describe("resolveCall", () => {
	registerProvider("tts", {
		id: "9router",
		defaultModel: "unused",
		synthesize: async () => ({ audio: new Uint8Array(), format: "mp3" }),
	});

	test("runs a per-call model on 9router, also under auto", () => {
		for (const selected of ["auto", "9router"]) {
			const call = resolveCall("tts", selected, "m/voice");
			expect([call.provider.id, call.model]).toEqual(["9router", "m/voice"]);
		}
	});

	test("uses the saved 9router model without one", () => {
		expect(resolveCall("tts", "9router").model).toBe(voiceConfig.ttsNineRouterModel);
	});

	test("never overrides another selected provider", () => {
		expect(() => resolveCall("tts", "openai", "m")).toThrow("model needs the 9router provider");
	});
});
