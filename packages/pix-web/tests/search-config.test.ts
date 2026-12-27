import { expect, test } from "bun:test";
import { searchSection } from "@xynogen/pix-runtime/sections";
import { createIsolatedRuntime } from "@xynogen/pix-runtime/testing";
import { saveSearchConfig } from "../src/search-config.ts";

test("search settings persist in unified config", async () => {
	const isolated = createIsolatedRuntime();
	try {
		expect(isolated.runtime.get(searchSection)).toEqual({
			provider: "auto",
			nineRouterModel: "exa",
		});
		await saveSearchConfig({ provider: "9router", nineRouterModel: "custom" }, isolated.runtime);
		await isolated.runtime.reload();
		expect(isolated.runtime.get(searchSection)).toEqual({
			provider: "9router",
			nineRouterModel: "custom",
		});
	} finally {
		isolated.cleanup();
	}
});
