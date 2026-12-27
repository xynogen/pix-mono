/** Characterisation of the binaries tab actions, info lines, footer and summary. */
import { afterEach, beforeEach, expect, spyOn, test } from "bun:test";
import * as ensure from "../src/binaries/ensure.ts";
import * as resolve from "../src/binaries/resolve.ts";
import * as store from "../src/binaries/store.ts";
import { createBinariesTab } from "../src/binaries-tab.ts";

const base = { hint: "install it", usedBy: ["pix-test"], downloadable: false, optional: false };
const rows: resolve.ToolLookup[] = [
	{ ...base, name: "good", state: "ok", path: "/bin/good", source: "user", choice: "/bin/good" },
	{ ...base, name: "need", state: "missing", downloadable: true },
	{ ...base, name: "other", state: "unsupported" },
];
const none = { up: false, down: false, enter: false };
const up = { ...none, up: true };
const down = { ...none, down: true };
const enter = { ...none, enter: true };

const spies: Array<{ mockRestore(): void }> = [];
let saved: unknown[][] = [];
let saveError: Error | undefined;
let renders = 0;

beforeEach(() => {
	saved = [];
	saveError = undefined;
	renders = 0;
	const state = { path: "/agent/binary.json", choices: {}, exists: false };
	spies.push(
		spyOn(resolve, "listTools").mockReturnValue(rows),
		spyOn(resolve, "toolVersion").mockResolvedValue("1.2.3"),
		spyOn(store, "syncBinaryStore").mockReturnValue(state),
		spyOn(store, "readBinaryStore").mockReturnValue(state),
		spyOn(store, "setBinaryChoice").mockImplementation((name, value) => {
			if (saveError) throw saveError;
			saved.push([name, value]);
			return state;
		}),
	);
});
afterEach(() => {
	for (const s of spies.splice(0)) s.mockRestore();
});

function make() {
	return createBinariesTab({
		env: {},
		// APC markers are zero-width, so colors stay assertable without breaking columns.
		theme: { fg: (c, t) => `\x1b_${c}\x07${t}\x1b_/\x07`, bold: (t) => t },
		requestRender: () => renders++,
	});
}
const tagged = (text = "") => text.replace(/\x1b_([\w/]+)\x07/g, "<$1>");
const status = (tab: ReturnType<typeof make>) => tagged(tab.view(200).info[0]);

test("enter re-checks a healthy row; moving drops the status", () => {
	const tab = make();
	expect(status(tab)).toBe("<text>good</> <muted>used by pix-test</>");
	expect(tab.handleInput("", enter)).toBe(true);
	expect(status(tab)).toBe("<muted>re-checked good</>");
	tab.handleInput("", down);
	expect(status(tab)).toContain("need");
	tab.handleInput("", up);
	tab.handleInput("r", none);
	expect(status(tab)).toBe("<muted>re-checked all binaries</>");
	expect(tab.handleInput("z", none)).toBe(false);
});

test("d and the path editor save the choice", () => {
	const tab = make();
	tab.handleInput("d", none);
	expect(status(tab)).toBe("<success>good → automatic (saved to binary.json)</>");

	tab.handleInput("e", none);
	expect(tab.editing).toBe(true);
	expect(tab.editingPath).toBe(true);
	expect(tab.view(200).footer).toEqual([
		["enter", "save (empty = automatic)"],
		["esc", "cancel"],
	]);
	tab.handleInput("2", none);
	tab.handleInput("\r", none);
	expect(tab.editingPath).toBe(false);
	expect(renders).toBeGreaterThan(0);
	expect(status(tab)).toBe("<success>good → /bin/good2 (saved to binary.json)</>");

	tab.handleInput("e", none);
	tab.handleInput("\x15", none);
	tab.handleInput("\r", none);
	tab.handleInput("e", none);
	tab.handleInput("\x1b", none);
	expect(tab.editingPath).toBe(false);
	expect(saved).toEqual([
		["good", null],
		["good", "/bin/good2"],
		["good", null],
	]);

	saveError = new Error("read only");
	tab.handleInput("d", none);
	expect(status(tab)).toBe("<error>read only</>");
});

test("enter installs a missing row once and reports each status", async () => {
	let report: ((s: ensure.ToolStatus) => void) | undefined;
	const job = Promise.withResolvers<resolve.ResolvedTool>();
	const install = spyOn(ensure, "ensureTool").mockImplementation((_name, opts) => {
		report = opts?.onStatus;
		return job.promise;
	});
	spies.push(install);
	const tab = make();
	tab.handleInput("", down);
	tab.handleInput("", enter);
	tab.handleInput("", enter);
	expect(install).toHaveBeenCalledTimes(1);
	expect(tagged(tab.view(200).body[1])).toContain("<accent>installing…</>");

	report?.({ kind: "downloading", name: "need", version: "2", url: "u", size: "1 MB" });
	expect(status(tab)).toBe("<accent>downloading need 2 (1 MB) from u</>");
	report?.({ kind: "installed", name: "need", version: "2", path: "/p", verified: true });
	expect(status(tab)).toBe("<success>installed need 2 → /p (sha256 verified)</>");
	report?.({ kind: "failed", name: "need", error: "no", hint: "apt" });
	job.reject(new Error("later"));
	await Bun.sleep(0);
	// A reported failure is not overwritten by the rejection.
	expect(status(tab)).toBe("<error>need: no — install: apt</>");
	expect(tab.view(200).body[1]).toContain("enter to install");
});

test("a rejection without a status becomes the status", async () => {
	spies.push(spyOn(ensure, "ensureTool").mockRejectedValue(new Error("offline")));
	const tab = make();
	tab.handleInput("", down);
	tab.handleInput("", enter);
	await Bun.sleep(0);
	expect(status(tab)).toBe("<error>offline</>");
});

test("lists guides, the store line and the plain summary", () => {
	const tab = make();
	expect(tab.view(200).footer).toEqual([
		["enter", "install/re-check"],
		["/", "search"],
		["e", "set path"],
		["d", "automatic"],
		["r", "refresh"],
	]);
	expect(tagged(tab.view(200).info[1])).toBe("<dim>/agent/binary.json · unset = automatic</>");
	expect(tab.summary()).toEqual([
		"  good: /bin/good (user)",
		"  need: missing",
		"  other: unsupported",
	]);
});
