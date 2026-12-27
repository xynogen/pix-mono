import { expect, test } from "bun:test";
import { fetchSection } from "@xynogen/pix-runtime/sections";
import { createIsolatedRuntime } from "@xynogen/pix-runtime/testing";
import { saveFetchConfig } from "../src/config.ts";

test("fetch settings persist in unified config", async () => {
	const isolated = createIsolatedRuntime();
	try {
		expect(isolated.runtime.get(fetchSection)).toEqual({
			provider: "auto",
			nineRouterModel: "exa",
		});
		await saveFetchConfig({ provider: "9router", nineRouterModel: "custom" }, isolated.runtime);
		await isolated.runtime.reload();
		expect(isolated.runtime.get(fetchSection)).toEqual({
			provider: "9router",
			nineRouterModel: "custom",
		});
	} finally {
		isolated.cleanup();
	}
});
