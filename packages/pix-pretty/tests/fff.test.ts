import { afterEach, describe, expect, test } from "bun:test";
import { isAbsolute, join } from "node:path";
import { cacheDir } from "@xynogen/pix-runtime/paths";
import { fffDestroy, fffEnsureFinder, fffState, getPiPrettyFffDir } from "../src/fff.ts";

const saved = process.env.PRETTY_FFF_DIR;
afterEach(() => {
	if (saved === undefined) delete process.env.PRETTY_FFF_DIR;
	else process.env.PRETTY_FFF_DIR = saved;
});

describe("fffEnsureFinder", () => {
	function fakeModule() {
		let finishScan = () => {};
		const finder = {
			isDestroyed: false,
			destroy() {
				this.isDestroyed = true;
			},
			waitForScan: () =>
				new Promise((resolve) => {
					finishScan = () => resolve({ ok: true, value: true });
				}),
		};
		fffState.module = { FileFinder: { create: () => ({ ok: true, value: finder }) } } as never;
		fffState.dbDir = "/tmp/fff-x";
		return { finder, finishScan: () => finishScan() };
	}

	afterEach(() => {
		fffDestroy();
		fffState.module = null;
		fffState.dbDir = null;
	});

	test("publishes the finder only after the scan", async () => {
		const fake = fakeModule();
		const pending = fffEnsureFinder("/tmp");
		expect(fffState.finder).toBeNull();
		fake.finishScan();
		await pending;
		expect(fffState.finder).toBe(fake.finder as never);
	});

	test("destroy during the scan drops the finder", async () => {
		const fake = fakeModule();
		const pending = fffEnsureFinder("/tmp");
		fffDestroy();
		fake.finishScan();
		expect(await pending).toBeNull();
		expect(fake.finder.isDestroyed).toBe(true);
		expect(fffState.finder).toBeNull();
	});
});

describe("getPiPrettyFffDir", () => {
	test("defaults to an absolute <cacheDir>/fff even without HOME", () => {
		delete process.env.PRETTY_FFF_DIR;
		const dir = getPiPrettyFffDir();
		expect(isAbsolute(dir)).toBe(true);
		expect(dir).toBe(join(cacheDir(), "fff"));
	});

	test("PRETTY_FFF_DIR overrides", () => {
		process.env.PRETTY_FFF_DIR = "/tmp/fff-x";
		expect(getPiPrettyFffDir()).toBe("/tmp/fff-x");
	});
});
