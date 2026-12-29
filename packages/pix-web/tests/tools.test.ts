import { describe, expect, test } from "bun:test";
import { configuredProvider, fetchConfig } from "../src/config.ts";
import { registerFetchProvider } from "../src/providers.ts";
import { searchTool } from "../src/search-tool.ts";
import { fetchTool } from "../src/tools.ts";

const shape = (parameters: unknown) => {
	const schema = parameters as { properties: Record<string, unknown>; required?: string[] };
	return { properties: Object.keys(schema.properties), required: schema.required };
};

describe("web action schemas", () => {
	test("fetch keeps provider routing in user settings", () => {
		expect(shape(fetchTool().parameters)).toEqual({
			properties: ["url", "format", "max_characters", "model"],
			required: ["url"],
		});
	});

	test("search keeps provider routing in user settings", () => {
		expect(shape(searchTool().parameters)).toEqual({
			properties: ["query", "search_type", "max_results", "model"],
			required: ["query"],
		});
	});
});

test("a per-call model runs on 9router only and never overrides another provider", () => {
	const config = (provider: string) => ({ provider, nineRouterModel: "exa" });
	expect(configuredProvider(config("auto"))).toBeUndefined();
	expect(configuredProvider(config("tavily"))).toEqual(["tavily"]);
	expect(configuredProvider(config("auto"), "tinyfish")).toEqual(["9router"]);
	expect(configuredProvider(config("9router"), "tinyfish")).toEqual(["9router"]);
	expect(() => configuredProvider(config("tavily"), "tinyfish")).toThrow("'tavily' is selected");
});

test("fetch marks every cut and applies no hidden cap", async () => {
	const settings = fetchConfig.provider;
	const content = "0123456789\n".repeat(1900); // 20,900 chars, under Pi's output limits
	let page = content;
	registerFetchProvider({ id: "a6", fetch: async ({ url }) => ({ url, content: page }) });
	fetchConfig.provider = "a6";
	try {
		const run = async (max_characters: number) => {
			const result = await fetchTool().execute(
				"a6",
				{ url: "https://example.test", max_characters },
				undefined,
				undefined,
				{} as never,
			);
			const first = result.content[0];
			return {
				text: first?.type === "text" ? first.text : "",
				meta: (result.details as { meta: string }).meta,
			};
		};

		const all = await run(0);
		expect(all.text).toEndWith(content);
		expect(all.meta).not.toContain("truncated");

		const capped = await run(100);
		expect(capped.text).toEndWith("\n\n[truncated]");
		expect(capped.meta).toContain("truncated");

		page = "x".repeat(60_000); // one line over the 50KB limit
		const huge = await run(0);
		expect(huge.text).toContain("x".repeat(50_000));
		expect(huge.text).toEndWith("\n\n[truncated]");
		expect(huge.meta).toContain("truncated");
	} finally {
		fetchConfig.provider = settings;
	}
});
