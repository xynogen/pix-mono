/**
 * deps.test.ts — repo-wide dependency hygiene checks.
 *
 * Guards against workspace:* protocol and bare "*" ranges leaking
 * into published package.json files (see #2, #4).
 * Also verifies pix-core dependency pins stay in sync with each
 * package's actual version.
 */

import { describe, expect, test } from "bun:test";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const packagesDir = join(import.meta.dir, "..", "packages");

interface PkgJson {
	name: string;
	version: string;
	main?: string;
	private?: boolean;
	pi?: {
		extensions?: string[];
		themes?: string | string[];
		skills?: string[];
	};
	files?: string[];
	dependencies?: Record<string, string>;
	devDependencies?: Record<string, string>;
	optionalDependencies?: Record<string, string>;
	peerDependencies?: Record<string, string>;
	exports?: Record<string, string>;
}

const DEP_FIELDS = ["dependencies", "devDependencies", "optionalDependencies"] as const;

function sourceFiles(dir: string): string[] {
	if (!existsSync(dir)) return [];
	const files: string[] = [];
	for (const entry of readdirSync(dir, { withFileTypes: true })) {
		const path = join(dir, entry.name);
		if (entry.isDirectory()) files.push(...sourceFiles(path));
		else if (/\.[cm]?[jt]sx?$/.test(entry.name)) files.push(path);
	}
	return files;
}

function internalImports(
	dir: string,
	productionOnly = false,
): { file: string; specifier: string }[] {
	const imports: { file: string; specifier: string }[] = [];
	const files = sourceFiles(dir).filter(
		(file) => !productionOnly || !/\.test\.[cm]?[jt]sx?$/.test(file),
	);
	for (const file of files) {
		const source = readFileSync(file, "utf8");
		// Line-leading specifiers are pix-core MEMBERS entries, loaded by dynamic import.
		for (const match of source.matchAll(
			/(?:from\s*|import\s*\(|^\s*)(["'])(@xynogen\/[^"']+)\1/gm,
		)) {
			if (match[2]) imports.push({ file, specifier: match[2] });
		}
	}
	return imports;
}

// Collect all publishable packages
const pkgs: { name: string; dir: string; pkg: PkgJson }[] = [];
for (const entry of readdirSync(packagesDir)) {
	const pkgPath = join(packagesDir, entry, "package.json");
	if (!existsSync(pkgPath)) continue;
	const pkg: PkgJson = JSON.parse(readFileSync(pkgPath, "utf8"));
	if (pkg.private) continue;
	pkgs.push({ name: pkg.name, dir: entry, pkg });
}

describe("package onboarding", () => {
	test("package names and Pi manifest paths match the workspace", () => {
		const violations: string[] = [];
		for (const { name, dir, pkg } of pkgs) {
			if (name !== `@xynogen/${dir}`)
				violations.push(`${dir}: expected name @xynogen/${dir}, got ${name}`);
			const entries = [...(pkg.pi?.extensions ?? [])];
			const themes = pkg.pi?.themes;
			if (typeof themes === "string") entries.push(themes);
			else if (themes) entries.push(...themes);
			for (const entry of entries) {
				if (!existsSync(join(packagesDir, dir, entry)))
					violations.push(`${name}: missing pi entry ${entry}`);
			}
		}
		expect(violations).toEqual([]);
	});

	test("does not recommend the replaced pi-lens package", () => {
		const installer = readFileSync(join(import.meta.dir, "install.sh"), "utf8");
		expect(installer).not.toContain("npm:pi-lens");
	});

	test("uninstaller covers every package except its documented updater exception", () => {
		const uninstaller = readFileSync(join(import.meta.dir, "uninstall.sh"), "utf8");
		const violations = pkgs
			.filter(({ name }) => name !== "@xynogen/pix-update")
			.filter(({ name }) => !uninstaller.includes(`npm:${name}`))
			.map(({ name }) => `${name}: missing from uninstall.sh`);
		expect(violations).toEqual([]);
	});
});

describe("dependency architecture", () => {
	test("internal dependency graph is acyclic", () => {
		const graph = new Map(
			pkgs.map(({ name, pkg }) => [
				name,
				Object.keys(pkg.dependencies ?? {}).filter((dep) => dep.startsWith("@xynogen/")),
			]),
		);
		const visiting = new Set<string>();
		const visited = new Set<string>();
		const violations: string[] = [];
		const visit = (name: string, path: string[]) => {
			if (visiting.has(name)) {
				violations.push([...path, name].join(" → "));
				return;
			}
			if (visited.has(name)) return;
			visiting.add(name);
			for (const dep of graph.get(name) ?? []) visit(dep, [...path, name]);
			visiting.delete(name);
			visited.add(name);
		};
		for (const name of graph.keys()) visit(name, []);
		expect(violations).toEqual([]);
	});

	test("dependencies follow shared-layer boundaries", () => {
		const shared = new Set(["@xynogen/pix-runtime", "@xynogen/pix-data", "@xynogen/pix-pretty"]);
		const allowedFeatureEdges = new Set(["@xynogen/pix-skills → @xynogen/pix-gate"]);
		const violations: string[] = [];
		for (const { name, pkg } of pkgs) {
			for (const dep of Object.keys(pkg.dependencies ?? {}).filter((item) =>
				item.startsWith("@xynogen/"),
			)) {
				const edge = `${name} → ${dep}`;
				const allowed =
					name === "@xynogen/pix-core" ||
					((name === "@xynogen/pix-data" || name === "@xynogen/pix-pretty") &&
						dep === "@xynogen/pix-runtime") ||
					(!shared.has(name) && shared.has(dep)) ||
					allowedFeatureEdges.has(edge);
				if (!allowed) violations.push(edge);
			}
		}
		expect(violations).toEqual([]);
	});

	test("runtime dependencies have production imports", () => {
		const violations: string[] = [];
		for (const { name, dir, pkg } of pkgs) {
			const imported = new Set(
				internalImports(join(packagesDir, dir, "src"), true).map(({ specifier }) =>
					specifier.split("/").slice(0, 2).join("/"),
				),
			);
			for (const dep of Object.keys(pkg.dependencies ?? {}).filter((item) =>
				item.startsWith("@xynogen/"),
			)) {
				if (!imported.has(dep)) violations.push(`${name} → ${dep}`);
			}
		}
		expect(violations).toEqual([]);
	});

	test("production imports declare their internal dependencies", () => {
		const violations: string[] = [];
		for (const { name, dir, pkg } of pkgs) {
			const declared = new Set(DEP_FIELDS.flatMap((field) => Object.keys(pkg[field] ?? {})));
			for (const { file, specifier } of internalImports(join(packagesDir, dir, "src"))) {
				const dep = specifier.split("/").slice(0, 2).join("/");
				if (dep !== name && !declared.has(dep))
					violations.push(`${name}: ${file} imports undeclared ${dep}`);
			}
		}
		expect(violations).toEqual([]);
	});

	test("packages do not import another package through src internals", () => {
		const violations = pkgs.flatMap(({ name, dir }) =>
			internalImports(join(packagesDir, dir, "src"))
				.filter(({ specifier }) => /\/src(?:\/|$)/.test(specifier))
				.map(({ file, specifier }) => `${name}: ${file} imports ${specifier}`),
		);
		expect(violations).toEqual([]);
	});

	test("public export targets exist", () => {
		const violations = pkgs.flatMap(({ name, dir, pkg }) =>
			Object.entries(pkg.exports ?? {})
				.filter(
					([, target]) => !target.includes("*") && !existsSync(join(packagesDir, dir, target)),
				)
				.map(([key, target]) => `${name}: ${key} targets missing ${target}`),
		);
		expect(violations).toEqual([]);
	});

	test("Pi extensions expose a public extension entrypoint", () => {
		const violations = pkgs
			.filter(({ pkg }) => (pkg.pi?.extensions?.length ?? 0) > 0)
			.filter(({ dir, pkg }) => {
				const extension = pkg.pi?.extensions?.[0]?.replace(/^\.\//, "");
				const main = pkg.main?.replace(/^\.\//, "");
				if (!main || extension === main || pkg.exports?.["./extension"]) return false;
				const mainSource = readFileSync(join(packagesDir, dir, main), "utf8");
				return !/export\s*\{\s*default\s*\}\s*from/.test(mainSource);
			})
			.map(({ name }) => `${name}: extension differs from main but has no public entrypoint`);
		expect(violations).toEqual([]);
	});
});

describe("feature package shape", () => {
	// The shape most feature packages already share; shared layers and the pix-core aggregator own theirs.
	const SHARED = new Set(["pix-runtime", "pix-pretty", "pix-data", "pix-core"]);
	const features = pkgs.filter(({ dir, pkg }) => !SHARED.has(dir) && pkg.pi?.extensions);
	const REQUIRED_FILES = ["src", "README.md", "LICENSE"];
	const ENTRIES = ["src/index.ts", "src/extension.ts"];

	test("every entry registers through once(pi, <package dir>)", () => {
		const violations = features
			.filter(
				({ dir }) =>
					!sourceFiles(join(packagesDir, dir, "src")).some((file) =>
						readFileSync(file, "utf8").includes(`once(pi, "${dir}"`),
					),
			)
			.map(({ name, dir }) => `${name}: no once(pi, "${dir}", …) load guard`);
		expect(violations).toEqual([]);
	});

	test("manifests match the shared shape", () => {
		const violations: string[] = [];
		for (const { name, dir, pkg } of features) {
			const manifest = pkg as PkgJson & { files?: string[]; type?: string };
			for (const entry of REQUIRED_FILES)
				if (!manifest.files?.includes(entry)) violations.push(`${name}: files lacks ${entry}`);
			if (manifest.type !== "module") violations.push(`${name}: type must be module`);
			if (pkg.main !== "src/index.ts") violations.push(`${name}: main must be src/index.ts`);
			const entries = pkg.pi?.extensions ?? [];
			if (entries.length !== 1 || !ENTRIES.includes(entries[0] ?? ""))
				violations.push(`${name}: pi.extensions must be one of ${ENTRIES.join(", ")}`);
			for (const key of Object.keys(pkg.exports ?? {}))
				if (key.includes("*"))
					violations.push(`${name}: wildcard export ${key} exposes src internals`);
			for (const file of ["README.md", "LICENSE"])
				if (!existsSync(join(packagesDir, dir, file))) violations.push(`${name}: missing ${file}`);
			for (const [peer, range] of Object.entries(pkg.peerDependencies ?? {}))
				if (peer.startsWith("@earendil-works/") && range !== "*")
					violations.push(`${name}: host peer ${peer} must be "*"`);
			for (const field of DEP_FIELDS)
				for (const dep of Object.keys(pkg[field] ?? {}))
					if (dep.startsWith("@earendil-works/"))
						violations.push(`${name}: host package ${dep} must be a peer, not ${field}`);
		}
		expect(violations).toEqual([]);
	});

	test("tests live in tests/, never in the published src/", () => {
		const violations = pkgs.flatMap(({ dir }) => {
			const src = join(packagesDir, dir, "src");
			if (!existsSync(src)) return [];
			return (readdirSync(src, { recursive: true }) as string[])
				.filter((file) => /\.(test|fixture)\.[cm]?[jt]sx?$|\.snap$|__snapshots__/.test(file))
				.map((file) => `${dir}/src/${file}`);
		});
		expect(violations).toEqual([]);
	});

	test("tool bodies take their indent from pix-pretty, never a local copy", () => {
		// BODY_PAD is the body column itself; only pix-pretty's body helpers may place it.
		// A plugin builds plain rows and hands them to bodyText/bodyBlock/bodyRows/glyphBody.
		const LOCAL = [
			[/\bBODY_PAD\b/, "uses BODY_PAD; use bodyLine/bodyText/bodyBlock/bodyRows"],
			[/^const (BODY|HANG|BODY_INDENT) = /m, "defines its own body indent"],
			[/^function (bodyBlock|bodyText|bodyLine)\b/m, "redefines a pix-pretty body helper"],
		] as const;
		const violations = pkgs
			.filter(({ dir }) => dir !== "pix-pretty")
			.flatMap(({ dir }) =>
				sourceFiles(join(packagesDir, dir, "src")).flatMap((file) => {
					const source = readFileSync(file, "utf8");
					return LOCAL.filter(([re]) => re.test(source)).map(
						([, why]) => `${file.slice(packagesDir.length + 1)}: ${why}`,
					);
				}),
			);
		expect(violations).toEqual([]);
	});
});

describe("dependency hygiene", () => {
	test("extension packages use the host typebox copy", () => {
		const violations = pkgs
			.filter(
				({ pkg }) =>
					pkg.dependencies?.typebox ||
					(pkg.peerDependencies?.typebox && pkg.peerDependencies.typebox !== "*"),
			)
			.map(({ name }) => `${name}: typebox must be a * peer dependency`);
		expect(violations).toEqual([]);
	});

	test("no workspace: protocol in any published package", () => {
		const violations: string[] = [];
		for (const { name, pkg } of pkgs) {
			for (const field of DEP_FIELDS) {
				const deps = pkg[field];
				if (!deps) continue;
				for (const [dep, range] of Object.entries(deps)) {
					if (range.startsWith("workspace:")) {
						violations.push(`${name} → ${field}.${dep}: "${range}"`);
					}
				}
			}
		}
		expect(violations).toEqual([]);
	});

	test("no bare * ranges for @xynogen/ deps in any published package", () => {
		const violations: string[] = [];
		for (const { name, pkg } of pkgs) {
			for (const field of DEP_FIELDS) {
				const deps = pkg[field];
				if (!deps) continue;
				for (const [dep, range] of Object.entries(deps)) {
					if (dep.startsWith("@xynogen/") && range === "*") {
						violations.push(`${name} → ${field}.${dep}: "*"`);
					}
				}
			}
		}
		expect(violations).toEqual([]);
	});

	test("all @xynogen/ deps use caret ranges", () => {
		const violations: string[] = [];
		for (const { name, pkg } of pkgs) {
			for (const field of DEP_FIELDS) {
				const deps = pkg[field];
				if (!deps) continue;
				for (const [dep, range] of Object.entries(deps)) {
					if (dep.startsWith("@xynogen/") && !range.startsWith("^")) {
						violations.push(`${name} → ${field}.${dep}: "${range}" (expected ^x.y.z)`);
					}
				}
			}
		}
		expect(violations).toEqual([]);
	});

	test("every @xynogen/ range accepts the workspace version", () => {
		// A range that misses it installs a second copy. Two pix-runtime copies share one global
		// config, so an old schema can then act on new settings.
		const versions = new Map(pkgs.map(({ name, pkg }) => [name, pkg.version]));
		const violations = pkgs.flatMap(({ name, pkg }) =>
			DEP_FIELDS.flatMap((field) =>
				Object.entries(pkg[field] ?? {})
					.filter(([dep, range]) => {
						const version = versions.get(dep);
						return version !== undefined && !Bun.semver.satisfies(version, range);
					})
					.map(([dep, range]) => `${name} → ${dep}: ${range} excludes ${versions.get(dep)}`),
			),
		);
		expect(violations).toEqual([]);
	});

	test("pix-core dependency pins match each package's actual version", () => {
		const corePkg = pkgs.find((p) => p.name === "@xynogen/pix-core");
		if (!corePkg) throw new Error("pix-core not found in packages/");
		const coreDeps = corePkg.pkg.dependencies ?? {};
		const violations: string[] = [];

		for (const [dep, range] of Object.entries(coreDeps)) {
			if (!dep.startsWith("@xynogen/")) continue;
			const pkgName = dep.replace("@xynogen/", "");
			const target = pkgs.find((p) => p.dir === pkgName);
			if (!target) {
				violations.push(`${dep}: package not found in packages/`);
				continue;
			}
			const pinBase = range.replace(/^[\^~>=<]*/, "");
			if (pinBase !== target.pkg.version) {
				violations.push(
					`${dep}: pix-core pins ${range} (base ${pinBase}) but actual is ${target.pkg.version}`,
				);
			}
		}

		expect(violations).toEqual([]);
	});

	test("pix-core activates every direct Pix dependency", () => {
		const core = pkgs.find((p) => p.name === "@xynogen/pix-core");
		if (!core) throw new Error("pix-core not found in packages/");
		const extension = readFileSync(join(packagesDir, "pix-core", "src", "extension.ts"), "utf8");
		const violations = Object.keys(core.pkg.dependencies ?? {})
			.filter((name) => name.startsWith("@xynogen/"))
			.filter((name) => !extension.includes(`"${name}`))
			.map((name) => `${name}: dependency is not listed by pix-core/src/extension.ts`);
		expect(violations).toEqual([]);
	});

	test("every standalone Pix extension is offered by the installer", () => {
		const core = pkgs.find((p) => p.name === "@xynogen/pix-core");
		if (!core) throw new Error("pix-core not found in packages/");
		const bundled = new Set<string>([core.name]);
		const pending = Object.keys(core.pkg.dependencies ?? {}).filter((name) =>
			name.startsWith("@xynogen/"),
		);
		while (pending.length > 0) {
			const name = pending.pop();
			if (!name || bundled.has(name)) continue;
			bundled.add(name);
			const pkg = pkgs.find((candidate) => candidate.name === name);
			pending.push(
				...Object.keys(pkg?.pkg.dependencies ?? {}).filter((dep) => dep.startsWith("@xynogen/")),
			);
		}

		const installer = readFileSync(join(import.meta.dir, "install.sh"), "utf8");
		const violations = pkgs
			.filter(({ name, pkg }) => pkg.pi && name !== "@xynogen/pix-themes" && !bundled.has(name))
			.filter(({ name }) => !installer.includes(`npm:${name}|`))
			.map(({ name }) => `${name}: not bundled by pix-core or listed in OPTIN_PIX_PACKAGES`);

		expect(violations).toEqual([]);
	});
});

describe("skill packaging", () => {
	// The loader ships the shared catalogue; every other package ships only the skill for its own tools.
	const CATALOGUE = "pix-skills";

	/** Both layouts the loader accepts: `skills/<name>.md` and `skills/<name>/SKILL.md`. */
	function skillsIn(dir: string): { name: string; file: string }[] {
		const root = join(packagesDir, dir, "skills");
		if (!existsSync(root)) return [];
		const found: { name: string; file: string }[] = [];
		for (const entry of readdirSync(root, { withFileTypes: true })) {
			if (entry.isDirectory()) {
				const file = join(root, entry.name, "SKILL.md");
				if (existsSync(file)) found.push({ name: entry.name, file });
			} else if (entry.name.endsWith(".md")) {
				found.push({ name: entry.name.slice(0, -3), file: join(root, entry.name) });
			}
		}
		return found;
	}

	test("shipped skills are declared, published, and named after their package", () => {
		const violations: string[] = [];
		for (const { name, dir, pkg } of pkgs) {
			const shipped = skillsIn(dir);
			const declared = (pkg.pi?.skills ?? []).map((entry) =>
				entry.replace(/^\.\//, "").replace(/\/$/, ""),
			);
			if (shipped.length > 0 && !declared.includes("skills"))
				violations.push(`${name}: skills/ is not declared in pi.skills`);
			for (const entry of declared)
				if (!existsSync(join(packagesDir, dir, entry)))
					violations.push(`${name}: pi.skills "${entry}" does not exist`);
			if (declared.length > 0 && !pkg.files?.includes("skills"))
				violations.push(`${name}: files must include skills`);
			if (dir === CATALOGUE) continue;
			for (const { name: skill } of shipped)
				if (skill !== dir) violations.push(`${dir}: skill ${skill} is not named after its package`);
		}
		expect(violations).toEqual([]);
	});

	test("skill names are unique, match frontmatter, and every pix-* skill has a package", () => {
		const violations: string[] = [];
		const owners = new Map<string, string>();
		for (const { dir } of pkgs) {
			for (const { name: skill, file } of skillsIn(dir)) {
				const owner = owners.get(skill);
				if (owner) violations.push(`skill ${skill} is shipped by both ${owner} and ${dir}`);
				owners.set(skill, dir);
				if (skill.startsWith("pix-") && !existsSync(join(packagesDir, skill)))
					violations.push(`${dir}: skill ${skill} has no matching package`);
				const declared = /^---\r?\n[\s\S]*?^name:\s*([^\s]+)/m.exec(
					readFileSync(file, "utf8"),
				)?.[1];
				if (declared !== skill)
					violations.push(`${dir}/skills: frontmatter name "${declared}" is not "${skill}"`);
			}
		}
		expect(violations).toEqual([]);
	});
});
