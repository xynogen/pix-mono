/**
 * always-background.test.ts — Regression guards for the background-by-default
 * policy. An explicit background: false is the only foreground/blocking opt-in.
 */

import { describe, expect, test } from "bun:test";
import { runsInBackground } from "../src/tools.ts";

// ── Tool execution mode ──────────────────────────────────────────────────────

describe("agent execution mode", () => {
	test("omitted background defaults to non-blocking execution", () => {
		expect(runsInBackground(undefined)).toBe(true);
	});

	test("background: true remains non-blocking", () => {
		expect(runsInBackground(true)).toBe(true);
	});

	test("only background: false opts into blocking inline results", () => {
		expect(runsInBackground(false)).toBe(false);
	});
});
