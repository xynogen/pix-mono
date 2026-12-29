import { expect, test } from "bun:test";
import { ALWAYS_ON_TOOLS } from "@xynogen/pix-runtime/always-on";

test("tool loaders are always on", () => {
	for (const name of ["tool_search", "codemode", "read_skills"])
		expect(ALWAYS_ON_TOOLS.has(name)).toBe(true);
});
