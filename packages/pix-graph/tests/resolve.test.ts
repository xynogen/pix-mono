import { afterEach, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tempDir } from "@xynogen/pix-runtime/paths";
import { createResolver } from "../src/resolve.ts";

const dirs: string[] = [];
afterEach(() => {
	for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

test("replaces every * in a package.json exports pattern target", () => {
	const root = mkdtempSync(join(tempDir(), "pix-graph-resolve-"));
	dirs.push(root);
	mkdirSync(join(root, "packages/p/src/features/foo"), { recursive: true });
	writeFileSync(
		join(root, "packages/p/package.json"),
		'{"name":"@x/p","exports":{"./features/*":"./src/features/*/index-*.ts"}}',
	);
	writeFileSync(join(root, "packages/p/src/features/foo/index-foo.ts"), "export const x = 1;\n");
	writeFileSync(join(root, "packages/p/src/main.ts"), 'export { x } from "@x/p/features/foo";\n');

	const resolver = createResolver(
		["packages/p/src/main.ts", "packages/p/src/features/foo/index-foo.ts"],
		root,
	);
	expect(resolver.resolve("packages/p/src/main.ts", "@x/p/features/foo")).toBe(
		"packages/p/src/features/foo/index-foo.ts",
	);
});
