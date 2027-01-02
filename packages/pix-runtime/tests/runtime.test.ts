import { afterEach, describe, expect, it } from "bun:test";
import { chmodSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { hostname } from "node:os";
import { join } from "node:path";
import { migrate } from "../src/migrations.ts";
import { FileStorage, type StorageAdapter } from "../src/persistence.ts";
import { SectionRegistry } from "../src/registry.ts";
import { createRuntime, saveSection } from "../src/runtime.ts";
import { defineSection, stripDefaults } from "../src/schema.ts";
import { collapseSection } from "../src/sections/collapse.ts";
import { compactionSection } from "../src/sections/compaction.ts";
import { editSection } from "../src/sections/edit.ts";
import { gateSection } from "../src/sections/gate.ts";
import { prettySection } from "../src/sections/index.ts";
import { ioSection } from "../src/sections/io.ts";
import { optimizerSection } from "../src/sections/optimizer.ts";
import { extensionsSection } from "../src/sections/services.ts";
import { createIsolatedRuntime, type IsolatedRuntime } from "../src/testing.ts";

let iso: IsolatedRuntime | null = null;
function fresh(): IsolatedRuntime {
	iso = createIsolatedRuntime();
	return iso;
}
afterEach(() => {
	iso?.cleanup();
	iso = null;
});

function readConfig(dir: string): Record<string, unknown> {
	const p = join(dir, "pix.json");
	return existsSync(p) ? (JSON.parse(readFileSync(p, "utf-8")) as Record<string, unknown>) : {};
}

describe("schema and normalization", () => {
	it("resolves defaults for a missing file", () => {
		const { runtime } = fresh();
		expect(runtime.get(prettySection).icons).toBe("nerd");
		expect(runtime.get(prettySection).maxRenderWidth).toBe("65%");
		expect(runtime.get(prettySection).maxRenderHeight).toBe("80%");
		expect(runtime.get(collapseSection).enabled).toBe(true);
		expect(runtime.get(compactionSection).minimumTokens).toBe(100_000);
		expect(runtime.get(gateSection).guardrails).toBe("on");
		expect(runtime.get(ioSection).timeoutSec).toBe(30);
		expect(runtime.get(optimizerSection).rtk).toBe("on");
	});

	it("parses modal size limits and falls back for invalid values", async () => {
		const { runtime, agentDir } = fresh();
		writeFileSync(
			join(agentDir, "pix.json"),
			JSON.stringify({ pretty: { maxRenderWidth: 88, maxRenderHeight: "70%" } }),
		);
		await runtime.reload();
		expect(runtime.get(prettySection).maxRenderWidth).toBe(88);
		expect(runtime.get(prettySection).maxRenderHeight).toBe("70%");

		writeFileSync(
			join(agentDir, "pix.json"),
			JSON.stringify({ pretty: { maxRenderWidth: "wide", maxRenderHeight: "120%" } }),
		);
		await runtime.reload();
		expect(runtime.get(prettySection).maxRenderWidth).toBe("65%");
		expect(runtime.get(prettySection).maxRenderHeight).toBe("80%");
	});

	it("parses a positive network timeout and falls back for invalid values", async () => {
		const { runtime, agentDir } = fresh();
		writeFileSync(join(agentDir, "pix.json"), JSON.stringify({ io: { timeoutSec: 120 } }));
		await runtime.reload();
		expect(runtime.get(ioSection).timeoutSec).toBe(120);

		writeFileSync(join(agentDir, "pix.json"), JSON.stringify({ io: { timeoutSec: 0 } }));
		await runtime.reload();
		expect(runtime.get(ioSection).timeoutSec).toBe(30);
	});

	it("keeps the edit syntax guard off unless set to true", async () => {
		const { runtime, agentDir } = fresh();
		await runtime.reload();
		expect(runtime.get(editSection).rejectNewSyntaxErrors).toBe(false);
		for (const [raw, want] of [
			[true, true],
			["yes", false],
		] as const) {
			writeFileSync(
				join(agentDir, "pix.json"),
				JSON.stringify({ edit: { rejectNewSyntaxErrors: raw } }),
			);
			await runtime.reload();
			expect(runtime.get(editSection).rejectNewSyntaxErrors).toBe(want);
		}
	});

	it("enforces a 25k minimum compaction floor", async () => {
		const { runtime, agentDir } = fresh();
		writeFileSync(
			join(agentDir, "pix.json"),
			JSON.stringify({ compaction: { minimumTokens: 300_000 } }),
		);
		await runtime.reload();
		expect(runtime.get(compactionSection).minimumTokens).toBe(300_000);

		// 30k is above the 25k floor — passes through untouched.
		writeFileSync(
			join(agentDir, "pix.json"),
			JSON.stringify({ compaction: { minimumTokens: 30_000 } }),
		);
		await runtime.reload();
		expect(runtime.get(compactionSection).minimumTokens).toBe(30_000);

		// Below the floor clamps up to 25k.
		writeFileSync(
			join(agentDir, "pix.json"),
			JSON.stringify({ compaction: { minimumTokens: 10_000 } }),
		);
		await runtime.reload();
		expect(runtime.get(compactionSection).minimumTokens).toBe(25_000);
	});

	it("ignores the removed gate.disableDefaults field", async () => {
		const { runtime, agentDir } = fresh();
		writeFileSync(join(agentDir, "pix.json"), JSON.stringify({ gate: { disableDefaults: true } }));
		await runtime.reload();
		expect(runtime.get(gateSection).guardrails).toBe("on");
	});

	it("falls back invalid fields individually and diagnoses bad gate regex", () => {
		const { runtime, agentDir } = fresh();
		writeFileSync(
			join(agentDir, "pix.json"),
			JSON.stringify({
				pretty: { icons: "bogus", maxRenderLines: -5 },
				gate: { extraRules: [{ pattern: "(" }, { pattern: "ok" }], autoApprove: ["[", "^ls$"] },
			}),
		);
		runtime.reload();
		expect(runtime.get(prettySection).icons).toBe("nerd");
		expect(runtime.get(prettySection).maxRenderLines).toBe(150);
		expect(runtime.get(gateSection).extraRules).toHaveLength(1);
		expect(runtime.get(gateSection).autoApprove).toEqual(["^ls$"]);
		expect(runtime.diagnostics().some((d) => d.code === "INVALID_VALUE")).toBe(true);
	});

	it("returns deeply frozen snapshots", () => {
		const { runtime } = fresh();
		const pretty = runtime.get(prettySection) as { icons: string };
		expect(() => {
			pretty.icons = "ascii";
		}).toThrow();
	});

	it("strips defaults recursively", () => {
		const section: Record<string, unknown> = {
			icons: "nerd",
			diff: { splitMinWidth: 150, splitMinCodeWidth: 99 },
		};
		const remaining = stripDefaults(section, prettySection.defaults as Record<string, unknown>);
		expect(remaining).toBeGreaterThan(0);
		expect(section).toEqual({ diff: { splitMinCodeWidth: 99 } });
	});
});

describe("persistence", () => {
	it("writes only non-default values and preserves unknown fields", async () => {
		const { runtime, agentDir } = fresh();
		writeFileSync(join(agentDir, "pix.json"), JSON.stringify({ future: { x: 1 } }));
		await runtime.init();
		await runtime.update(prettySection, { icons: "ascii" });
		const doc = readConfig(agentDir);
		expect(doc.$version).toBe(1);
		expect(doc.future).toEqual({ x: 1 });
		expect(doc.pretty).toEqual({ icons: "ascii" });
		expect(doc.collapse).toBeUndefined(); // all defaults → omitted
	});

	it("writes guardrails using its positive on/off representation", async () => {
		const { runtime, agentDir } = fresh();
		await runtime.update(gateSection, { guardrails: "off" });
		expect(readConfig(agentDir).gate).toEqual({ guardrails: "off" });
	});

	it("leaves no temp file after a successful write", async () => {
		const { runtime, agentDir } = fresh();
		await runtime.update(collapseSection, { delaySec: 30 });
		const p = join(agentDir, "pix.json");
		const dir = readFileSync(p, "utf-8");
		expect(dir).toContain("30");
		// no stray tmp files
		const { readdirSync } = await import("node:fs");
		expect(readdirSync(agentDir).some((f) => f.includes(".tmp-"))).toBe(false);
	});

	it("no-op updates neither write nor emit", async () => {
		const { runtime } = fresh();
		const change = await runtime.update(prettySection, { icons: "nerd" });
		expect(change).toBeUndefined();
	});

	it("functional updater sees the latest on-disk value", async () => {
		const { runtime, agentDir } = fresh();
		writeFileSync(join(agentDir, "pix.json"), JSON.stringify({ collapse: { delaySec: 20 } }));
		const change = await runtime.update(collapseSection, (c) => ({
			...c,
			delaySec: c.delaySec + 5,
		}));
		expect(change?.current.get(collapseSection).delaySec).toBe(25);
	});

	it("preserves the snapshot when a write fails", async () => {
		const storage: StorageAdapter = {
			path: "/virtual/pix.json",
			readRaw: () => undefined,
			ensureDir: () => {},
			transact: () => {
				throw new Error("disk full");
			},
		};
		const runtime = createRuntime({ agentDir: "/virtual", storage });
		const change = await runtime.update(prettySection, { icons: "ascii" });
		expect(change).toBeUndefined();
		expect(runtime.get(prettySection).icons).toBe("nerd");
		expect(runtime.diagnostics().some((d) => d.code === "WRITE_FAILED")).toBe(true);
	});

	it("never overwrites a malformed pix.json and reports PARSE_ERROR", async () => {
		const { runtime, agentDir } = fresh();
		const file = join(agentDir, "pix.json");
		const broken = '{ "pretty": { "icons": "ascii" }, }\n';
		writeFileSync(file, broken);
		await runtime.init();
		const change = await runtime.update(collapseSection, { delaySec: 30 });
		await runtime.reload();
		expect(change).toBeUndefined();
		expect(readFileSync(file, "utf-8")).toBe(broken);
		expect(runtime.get(collapseSection).delaySec).toBe(10);
		expect(runtime.diagnostics()).toContainEqual(
			expect.objectContaining({ code: "PARSE_ERROR", severity: "error" }),
		);
	});

	it("patches the file text read under the lock, not an earlier read", async () => {
		// readRaw() is the stale unlocked view. transact() hands in what another
		// process wrote meanwhile. That change must survive our write.
		let written = "";
		const storage: StorageAdapter = {
			path: "/virtual/pix.json",
			readRaw: () => undefined,
			ensureDir: () => {},
			transact: (fn) => {
				written = fn(JSON.stringify({ $version: 1, collapse: { delaySec: 42 } })) ?? "";
			},
		};
		const runtime = createRuntime({ agentDir: "/virtual", storage });
		await runtime.update(prettySection, { icons: "ascii" });
		expect(JSON.parse(written)).toMatchObject({
			collapse: { delaySec: 42 },
			pretty: { icons: "ascii" },
		});
	});

	it("reclaims a lock whose owner process is dead, without waiting for it to age", async () => {
		const { runtime, agentDir } = fresh();
		const lock = join(agentDir, "pix.json.lock");
		// PID 2^22 + 1 is past Linux pid_max and past macOS PIDs, so it is dead.
		writeFileSync(lock, JSON.stringify({ pid: 4_194_305, host: hostname() }));
		const started = Date.now();
		await runtime.update(prettySection, { icons: "ascii" });
		expect(Date.now() - started).toBeLessThan(1_000);
		expect((readConfig(agentDir).pretty as { icons: string }).icons).toBe("ascii");
		expect(existsSync(lock)).toBe(false);
	});

	it("does not remove a lock that another holder took over", () => {
		const { agentDir } = fresh();
		const lock = join(agentDir, "pix.json.lock");
		const other = JSON.stringify({ pid: process.pid, host: hostname(), token: "other" });
		new FileStorage(agentDir).transact(() => {
			// This holder stalled past the stale limit and another process locked.
			writeFileSync(lock, other);
			return undefined;
		});
		expect(readFileSync(lock, "utf8")).toBe(other);
	});

	it("waits for a fresh lock held by a live process instead of taking it", async () => {
		const { runtime, agentDir } = fresh();
		const lock = join(agentDir, "pix.json.lock");
		const holder = JSON.stringify({ pid: process.ppid, host: hostname() });
		writeFileSync(lock, holder);
		// The lock loop blocks this thread, so a child process releases the lock.
		const release = Bun.spawn([
			"bun",
			"-e",
			`await Bun.sleep(300); require("fs").rmSync(${JSON.stringify(lock)})`,
		]);
		const started = Date.now();
		await runtime.update(prettySection, { icons: "ascii" });
		await release.exited;
		expect(Date.now() - started).toBeGreaterThanOrEqual(250);
		expect((readConfig(agentDir).pretty as { icons: string }).icons).toBe("ascii");
	});

	// chmod has no effect on Windows ACLs, and root ignores the mode bits.
	it.skipIf(process.platform === "win32" || process.getuid?.() === 0)(
		"fails at once when the lock cannot be created (EACCES, not EEXIST)",
		() => {
			const { agentDir } = fresh();
			const storage = new FileStorage(agentDir);
			chmodSync(agentDir, 0o555);
			const started = Date.now();
			try {
				expect(() => storage.transact(() => "{}")).toThrow(/^could not create .*pix\.json\.lock$/);
				expect(Date.now() - started).toBeLessThan(1_000);
			} finally {
				chmodSync(agentDir, 0o755);
			}
		},
	);

	it("serializes concurrent updates without lost fields", async () => {
		const { runtime, agentDir } = fresh();
		await Promise.all([
			runtime.update(prettySection, { icons: "ascii" }),
			runtime.update(collapseSection, { delaySec: 30 }),
			runtime.update(optimizerSection, { caveman: "lite" }),
		]);
		const doc = readConfig(agentDir);
		expect((doc.pretty as { icons: string }).icons).toBe("ascii");
		expect((doc.collapse as { delaySec: number }).delaySec).toBe(30);
		expect((doc.optimizer as { caveman: string }).caveman).toBe("lite");
	});

	it("updating one field in a section never mutates its siblings", async () => {
		const { runtime } = fresh();
		await runtime.update(compactionSection, { triggerPercent: 20, minimumTokens: 150_000 });
		// Change only the percent — the token floor must survive untouched.
		await runtime.update(compactionSection, { triggerPercent: 50 });
		const mask = { maskKeep: 10, maskMinTokens: 5_000 };
		expect(runtime.get(compactionSection)).toEqual({
			triggerPercent: 50,
			minimumTokens: 150_000,
			...mask,
		});
		// Change only the floor — the percent must survive untouched.
		await runtime.update(compactionSection, { minimumTokens: 300_000 });
		expect(runtime.get(compactionSection)).toEqual({
			triggerPercent: 50,
			minimumTokens: 300_000,
			...mask,
		});
		// Masking knobs: integers >= 0; junk falls back to the default.
		await runtime.update(compactionSection, { maskKeep: 3.6, maskMinTokens: -5 });
		expect(runtime.get(compactionSection)).toMatchObject({ maskKeep: 4, maskMinTokens: 0 });
	});

	it("a NaN patch on one field heals it without corrupting siblings", async () => {
		const { runtime } = fresh();
		await runtime.update(compactionSection, { triggerPercent: 50, minimumTokens: 300_000 });
		// A bad write (e.g. Number("") from a stale picker) must re-validate to the
		// default, and must NOT blank the sibling into NaN.
		await runtime.update(compactionSection, { triggerPercent: Number.NaN });
		const mask = { maskKeep: 10, maskMinTokens: 5_000 };
		expect(runtime.get(compactionSection)).toEqual({
			triggerPercent: 60,
			minimumTokens: 300_000,
			...mask,
		});
		await runtime.update(compactionSection, { minimumTokens: Number.NaN });
		expect(runtime.get(compactionSection)).toEqual({
			triggerPercent: 60,
			minimumTokens: 100_000,
			...mask,
		});
	});
});

describe("migration", () => {
	it("adds $version and strips legacy color keys", () => {
		const { document, changed } = migrate(
			{ pretty: { icons: "ascii", theme: "x", diff: { bgAdd: "#000", splitMinWidth: 170 } } },
			{ diagnostic: () => {} },
		);
		expect(changed).toBe(true);
		expect(document.$version).toBe(1);
		const pretty = document.pretty as Record<string, unknown>;
		expect(pretty.theme).toBeUndefined();
		expect((pretty.diff as Record<string, unknown>).bgAdd).toBeUndefined();
		expect((pretty.diff as Record<string, unknown>).splitMinWidth).toBe(170);
	});

	it("removes legacy optimizer TOON state", () => {
		const { document, changed } = migrate(
			{ $version: 1, optimizer: { caveman: "lite", toon: "on", rtk: "on" } },
			{ diagnostic: () => {} },
		);

		expect(changed).toBe(true);
		expect(document.optimizer).toEqual({ caveman: "lite", rtk: "on" });
	});

	it("imports optimizer.json once and archives it", async () => {
		const { runtime, agentDir } = fresh();
		writeFileSync(
			join(agentDir, "optimizer.json"),
			JSON.stringify({ caveman: "ultra", rtk: "off" }),
		);
		await runtime.init();
		expect(runtime.get(optimizerSection).caveman).toBe("ultra");
		expect(runtime.get(optimizerSection).rtk).toBe("off");
		expect(existsSync(join(agentDir, "optimizer.json"))).toBe(false);
		expect(existsSync(join(agentDir, "optimizer.json.migrated-v1"))).toBe(true);
	});

	it("archives a legacy sidecar containing only TOON state", async () => {
		const { runtime, agentDir } = fresh();
		writeFileSync(join(agentDir, "pix.json"), JSON.stringify({ $version: 1 }));
		writeFileSync(join(agentDir, "optimizer.json"), JSON.stringify({ toon: "on" }));

		await runtime.init();

		expect(existsSync(join(agentDir, "optimizer.json"))).toBe(false);
		expect(existsSync(join(agentDir, "optimizer.json.migrated-v1"))).toBe(true);
		expect(runtime.get(optimizerSection)).toEqual({
			caveman: "off",
			rtk: "on",
			ponytail: "off",
			ste: "off",
		});
	});

	it("canonical optimizer value wins a sidecar conflict", async () => {
		const { runtime, agentDir } = fresh();
		writeFileSync(join(agentDir, "pix.json"), JSON.stringify({ optimizer: { caveman: "lite" } }));
		writeFileSync(join(agentDir, "optimizer.json"), JSON.stringify({ caveman: "ultra" }));
		await runtime.init();
		expect(runtime.get(optimizerSection).caveman).toBe("lite");
	});

	it("enters read-only mode for a future version", async () => {
		const { runtime, agentDir } = fresh();
		writeFileSync(join(agentDir, "pix.json"), JSON.stringify({ $version: 999 }));
		await runtime.init();
		const change = await runtime.update(prettySection, { icons: "ascii" });
		expect(change).toBeUndefined();
		expect(runtime.diagnostics().some((d) => d.code === "UNSUPPORTED_CONFIG_VERSION")).toBe(true);
	});

	it("never rewrites a file that became newer after load", async () => {
		const { runtime, agentDir } = fresh();
		const path = join(agentDir, "pix.json");
		await runtime.init();
		writeFileSync(path, JSON.stringify({ $version: 999 }));
		expect(await runtime.update(prettySection, { icons: "ascii" })).toBeUndefined();
		await runtime.reload();
		expect(await runtime.update(prettySection, { icons: "ascii" })).toBeUndefined();
		expect(readConfig(agentDir)).toEqual({ $version: 999 });

		// Restoring the file and reloading makes it writable again.
		writeFileSync(path, JSON.stringify({ $version: 1 }));
		await runtime.reload();
		expect(await runtime.update(prettySection, { icons: "ascii" })).toBeDefined();
	});
});

describe("events and lifecycle", () => {
	it("emits changed paths and current snapshot", async () => {
		const { runtime } = fresh();
		const seen: string[][] = [];
		runtime.subscribe((c) => seen.push([...c.changed]));
		await runtime.update(prettySection, { icons: "ascii" });
		expect(seen).toEqual([["pretty.icons"]]);
	});

	it("respects path filters", async () => {
		const { runtime } = fresh();
		let hits = 0;
		runtime.subscribe(() => hits++, { paths: ["optimizer.*"] });
		await runtime.update(prettySection, { icons: "ascii" });
		expect(hits).toBe(0);
		await runtime.update(optimizerSection, { caveman: "lite" });
		expect(hits).toBe(1);
	});

	it("delivers an immediate snapshot to new subscribers", () => {
		const { runtime } = fresh();
		let got: string | undefined;
		runtime.subscribe(
			(c) => {
				got = c.current.get(prettySection).icons;
			},
			{ immediate: true },
		);
		expect(got).toBe("nerd");
	});

	it("isolates listener errors", async () => {
		const { runtime } = fresh();
		runtime.subscribe(() => {
			throw new Error("boom");
		});
		let ok = false;
		runtime.subscribe(() => {
			ok = true;
		});
		await runtime.update(prettySection, { icons: "ascii" });
		expect(ok).toBe(true);
		expect(runtime.diagnostics().some((d) => d.code === "LISTENER_FAILED")).toBe(true);
	});

	it("init is single-flight and idempotent", async () => {
		const { runtime } = fresh();
		const [a, b] = await Promise.all([runtime.init(), runtime.init()]);
		expect(a).toBe(b);
	});

	it("a failed init is not cached, so the next init retries", async () => {
		let fail = true;
		const storage: StorageAdapter = {
			path: "/virtual/pix.json",
			readRaw: () => {
				if (fail) throw new Error("EACCES");
				return undefined;
			},
			ensureDir: () => {},
			transact: () => {},
		};
		const runtime = createRuntime({ agentDir: "/virtual", storage });
		await expect(runtime.init()).rejects.toThrow("EACCES");
		fail = false;
		await expect(runtime.init()).resolves.toBeDefined();
	});

	it("reset restores defaults", async () => {
		const { runtime } = fresh();
		await runtime.update(prettySection, { icons: "ascii" });
		await runtime.reset(prettySection);
		expect(runtime.get(prettySection).icons).toBe("nerd");
	});

	it("functional update survives a registry missing the section (version skew)", async () => {
		// Regression: a stale npm copy of the runtime (older registry without the
		// compaction section) claimed the process singleton; a functional updater
		// from a newer /pix command then received `undefined` and crashed pi.
		const { agentDir } = fresh();
		const skewed = createRuntime({
			agentDir,
			storage: new FileStorage(agentDir),
			registry: new SectionRegistry([prettySection, ioSection]),
		});
		const change = await skewed.update(compactionSection, (cur) => ({
			...cur,
			triggerPercent: cur.triggerPercent + 5,
		}));
		// The skewed registry can't diff/persist an unknown section — no change,
		// but crucially no crash.
		expect(change).toBeUndefined();
	});

	it("a reloaded schema adds new keys to the surviving runtime (Pi /reload)", async () => {
		// Regression: the singleton outlives a reload with the old pretty schema, so new
		// footer flags were dropped on every read and the /pix toggle never stuck.
		const { agentDir } = fresh();
		const { footer: _, ...oldDefaults } = prettySection.defaults;
		const oldPretty = defineSection({
			key: "pretty",
			defaults: oldDefaults as typeof prettySection.defaults,
			parse: () => oldDefaults as typeof prettySection.defaults,
		});
		const runtime = createRuntime({
			agentDir,
			storage: new FileStorage(agentDir),
			registry: new SectionRegistry([oldPretty]),
		}) as ReturnType<typeof createRuntime> & {
			adoptSections(h: readonly (typeof prettySection)[], version: string): void;
		};
		expect(runtime.get(prettySection).footer).toBeUndefined();
		runtime.adoptSections([prettySection], "999.0.0");
		await runtime.update(prettySection, { footer: { clock: false } });
		expect(runtime.get(prettySection).footer.clock).toBe(false);
		expect(JSON.parse(readFileSync(join(agentDir, "pix.json"), "utf8")).pretty.footer).toEqual({
			clock: false,
		});
	});

	it("a reload adds a section the surviving runtime never had (Pi /reload)", async () => {
		// Regression: `extensions` was added after the session started. The old registry lacked
		// it, so reads returned defaults: pix-core loaded disabled members after /reload.
		const { agentDir } = fresh();
		writeFileSync(
			join(agentDir, "pix.json"),
			JSON.stringify({ extensions: { disabled: ["@xynogen/pix-welcome"] } }),
		);
		const runtime = createRuntime({
			agentDir,
			storage: new FileStorage(agentDir),
			registry: new SectionRegistry([prettySection]),
		}) as ReturnType<typeof createRuntime> & {
			adoptSections(h: readonly (typeof extensionsSection)[]): void;
		};
		await runtime.init();
		expect(runtime.get(extensionsSection).disabled).toEqual([]);
		runtime.adoptSections([extensionsSection]);
		expect(runtime.get(extensionsSection).disabled).toEqual(["@xynogen/pix-welcome"]);
	});

	it("an older runtime copy never replaces newer section definitions", async () => {
		// Regression: a 0.22 copy loading after 0.26 handed back its schema without `ste`.
		const { runtime, agentDir } = fresh();
		const oldOptimizer = defineSection({
			key: "optimizer",
			defaults: { ponytail: "off" },
			parse: () => ({ ponytail: "off" }),
		});
		const adopter = runtime as typeof runtime & {
			adoptSections(h: readonly (typeof oldOptimizer)[], version?: string): void;
		};
		await runtime.update(optimizerSection, { ste: "full" });
		adopter.adoptSections([oldOptimizer]); // published copies pass no version
		adopter.adoptSections([oldOptimizer], "0.9.0");
		expect(runtime.get(optimizerSection).ste).toBe("full");
		await runtime.update(collapseSection, { delaySec: 7 });
		expect(readConfig(agentDir).optimizer).toEqual({ ste: "full" });
	});

	it("a write leaves every other section on disk as it was", async () => {
		const { runtime, agentDir } = fresh();
		const optimizer = { ste: "full", fromNewerPix: "keep" };
		writeFileSync(join(agentDir, "pix.json"), JSON.stringify({ optimizer }));
		await runtime.update(collapseSection, { delaySec: 7 });
		expect(readConfig(agentDir).optimizer).toEqual(optimizer);
		expect(readConfig(agentDir).collapse).toEqual({ delaySec: 7 });
	});
});

describe("saveSection", () => {
	it("persists the value and accepts an unchanged one", async () => {
		const { runtime, agentDir } = fresh();
		const value = { ...runtime.get(collapseSection), delaySec: 7 };
		await saveSection(collapseSection, "collapse", value, runtime);
		await saveSection(collapseSection, "collapse", value, runtime);
		expect(readConfig(agentDir).collapse).toEqual({ delaySec: 7 });
	});

	it("throws when the write fails", async () => {
		const { runtime, agentDir } = fresh();
		writeFileSync(join(agentDir, "pix.json"), "{");
		const value = { ...runtime.get(collapseSection), delaySec: 7 };
		await expect(saveSection(collapseSection, "collapse", value, runtime)).rejects.toThrow(
			"Failed to save collapse settings to pix.json",
		);
		expect(readFileSync(join(agentDir, "pix.json"), "utf-8")).toBe("{");
	});
});
