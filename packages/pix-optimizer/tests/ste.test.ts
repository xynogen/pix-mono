import { describe, expect, it } from "bun:test";
import { buildPrompt, LEVELS, resolveLevel } from "../src/ste.ts";

describe("ste levels", () => {
	it("has off plus three levels with numeric shortcuts", () => {
		expect([...LEVELS]).toEqual(["off", "lite", "full", "ultra"]);
		expect(["1", "2", "3", "0", "stop"].map(resolveLevel)).toEqual([
			"lite",
			"full",
			"ultra",
			"off",
			"off",
		]);
		expect(resolveLevel("micro")).toBeNull();
	});
});

describe("ste buildPrompt", () => {
	it("returns empty string for off", () => {
		expect(buildPrompt("off")).toBe("");
	});

	it("shares the base rules and keeps code exact at every level", () => {
		for (const level of ["lite", "full", "ultra"] as const) {
			const prompt = buildPrompt(level);
			expect(prompt).toContain("ASD-STE100");
			expect(prompt).toContain("Keep code, identifiers, commands, paths, and error strings exact");
			expect(prompt).toContain("Keep the article");
		}
	});

	it("gets stricter per level", () => {
		const lite = buildPrompt("lite");
		const full = buildPrompt("full");
		const ultra = buildPrompt("ultra");
		expect(lite).not.toContain("Max 20 words");
		expect(full).toContain("Max 20 words");
		expect(full).not.toContain("Strict word set");
		expect(ultra).toContain("Strict word set");
		expect(lite.length < full.length && full.length < ultra.length).toBe(true);
	});
});
