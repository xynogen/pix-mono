/**
 * grammars.test.ts — the multi-language routing and consent gate.
 *
 * These do NOT install anything. They check that the six native grammars and
 * Pix's Bash grammar parse without an install prompt, that a missing extra
 * grammar requests consent, and that unknown aliases are unsupported.
 */

import { describe, expect, test } from "bun:test";
import { ALL_LANGUAGES, isBundled, languageForFile } from "../../src/ast/engine.ts";
import { packageForLanguage, parseWithGrammar } from "../../src/ast/grammars.ts";

test("pre-cancelled parsing rejects before loading a grammar or asking consent", async () => {
	const reason = new Error("stop parsing");
	let prompts = 0;
	for (const lang of ["typescript", "python"]) {
		await expect(
			parseWithGrammar(
				lang,
				"",
				async () => {
					prompts++;
					return true;
				},
				AbortSignal.abort(reason),
			),
		).rejects.toBe(reason);
	}
	expect(prompts).toBe(0);
});

describe("language coverage", () => {
	test("advertises far more than the six bundled grammars", () => {
		expect(ALL_LANGUAGES.length).toBeGreaterThanOrEqual(20);
		expect(ALL_LANGUAGES).toContain("python");
		expect(ALL_LANGUAGES).toContain("go");
		expect(ALL_LANGUAGES).toContain("rust");
	});

	test("only six languages are bundled in-process", () => {
		const bundled = ALL_LANGUAGES.filter((l) => isBundled(l));
		expect(bundled.sort()).toEqual(["css", "html", "javascript", "jsx", "tsx", "typescript"]);
	});

	test("maps file extensions across languages", () => {
		expect(languageForFile("a.py")).toBe("python");
		expect(languageForFile("a.go")).toBe("go");
		expect(languageForFile("a.rs")).toBe("rust");
		expect(languageForFile("a.ts")).toBe("typescript");
	});

	test("each non-bundled language names a @ast-grep/lang-* package", () => {
		for (const lang of ALL_LANGUAGES) {
			if (isBundled(lang)) continue;
			expect(packageForLanguage(lang)).toMatch(/^@ast-grep\/lang-/);
		}
	});
});

describe("parseWithGrammar", () => {
	test.skipIf(process.platform === "win32" && process.arch !== "x64")(
		"parses a Bash pipeline with the runtime-owned grammar and no install prompt",
		async () => {
			const out = await parseWithGrammar("bash", "printf hello | wc -c", async () => {
				throw new Error("Bash must not request installation");
			});
			if (out.kind !== "ok") throw new Error(JSON.stringify(out));
			expect(out.root.children().map((node) => node.kind())).toEqual(["pipeline"]);
		},
	);

	for (const [lang, source] of [
		["typescript", "const x: number = 1;"],
		["tsx", "const x = <div />;"],
		["javascript", "const x = 1;"],
		["jsx", "const x = <div />;"],
		["css", "div { color: red; }"],
		["html", "<div>hello</div>"],
	] as const) {
		test(`${lang} parses without requesting installation`, async () => {
			const out = await parseWithGrammar(lang, source, async () => {
				throw new Error("Bundled grammars must not request installation");
			});
			expect(out.kind).toBe("ok");
		});
	}

	for (const lang of ["cobol", "hcl", "nix", "solidity"]) {
		test(`${lang} does not offer an unavailable grammar package`, async () => {
			expect(await parseWithGrammar(lang, "")).toEqual({ kind: "unsupported" });
			expect(packageForLanguage(lang)).toBeUndefined();
		});
	}

	for (const lang of ALL_LANGUAGES.filter((lang) => !isBundled(lang) && lang !== "bash")) {
		test(`${lang}: headless calls defer consent and rejection is remembered`, async () => {
			const out = await parseWithGrammar(lang, "");
			expect(["needs-install", "ok"]).toContain(out.kind);
			if (out.kind === "ok") return;
			expect(out).toEqual({ kind: "needs-install", pkg: packageForLanguage(lang)! });
			const prompts: string[] = [];
			const consent = async (pkg: string) => {
				prompts.push(pkg);
				return false;
			};
			const retried = await parseWithGrammar(lang, "", consent);
			expect(retried).toEqual({ kind: "declined", pkg: packageForLanguage(lang)! });
			expect(await parseWithGrammar(lang, "", consent)).toEqual(retried);
			expect(prompts).toEqual([packageForLanguage(lang)!]);
		});
	}
});
