import { describe, expect, it } from "bun:test";
import { parseUiPromptHandoff } from "../src/types.ts";

describe("UiSessionMessages", () => {
	describe("named handoff envelopes", () => {
		it("parses canonical intent-newline-json payloads", () => {
			expect(
				parseUiPromptHandoff(
					'visualization_annotations_submitted\n{"visualizationId":"flow","annotations":[]}',
				),
			).toEqual({
				intent: "visualization_annotations_submitted",
				params: { visualizationId: "flow", annotations: [] },
				raw: 'visualization_annotations_submitted\n{"visualizationId":"flow","annotations":[]}',
			});
		});

		it("ignores free-form prompts", () => {
			expect(parseUiPromptHandoff("Please analyze this chart")).toBeUndefined();
			expect(parseUiPromptHandoff("visualization_annotations_submitted {}")).toBeUndefined();
		});
	});
});
