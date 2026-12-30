/**
 * pix-command-keys.test.ts — keyboard handling of the /pix settings overlay.
 *
 * Regression tests for the Kitty keyboard protocol: terminals like Ghostty
 * encode arrows, escape, and plain letters as CSI-u escape sequences, so raw
 * string compares silently no-op. Every action is asserted under BOTH the
 * legacy and Kitty encodings.
 */

import { afterEach, describe, expect, it } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import {
	getKeybindings,
	KeybindingsManager,
	setKittyProtocolActive,
	TUI_KEYBINDINGS,
} from "@earendil-works/pi-tui";
import { once } from "../src/once.ts";
import { registerPixCommand } from "../src/pix-command.ts";
import { compactionSection } from "../src/sections/compaction.ts";
import { ioSection } from "../src/sections/io.ts";
import { prettySection } from "../src/sections/pretty.ts";
import { createIsolatedRuntime, type IsolatedRuntime } from "../src/testing.ts";

// ── Key fixtures (legacy bytes vs Kitty protocol sequences) ───────────────────
const KEYS = {
	up: { legacy: "\u001b[A", kitty: "\u001b[1;1A" },
	down: { legacy: "\u001b[B", kitty: "\u001b[1;1B" },
	left: { legacy: "\u001b[D", kitty: "\u001b[1;1D" },
	right: { legacy: "\u001b[C", kitty: "\u001b[1;1C" },
	escape: { legacy: "\u001b", kitty: "\u001b[27u" },
	enter: { legacy: "\r", kitty: "\u001b[13u" },
	space: { legacy: " ", kitty: "\u001b[32u" },
	pageUp: { legacy: "\u001b[5~", kitty: "\u001b[57421u" },
	pageDown: { legacy: "\u001b[6~", kitty: "\u001b[57422u" },
	k: { legacy: "k", kitty: "\u001b[107u" },
	j: { legacy: "j", kitty: "\u001b[106u" },
	q: { legacy: "q", kitty: "\u001b[113u" },
} as const;

const ENCODINGS = ["legacy", "kitty"] as const;

// ── Harness ───────────────────────────────────────────────────────────────────

interface Overlay {
	render(width: number): readonly string[];
	invalidate(): void;
	handleInput(data: string): void;
}

interface Driver {
	feed(data: string): void;
	behaviour(): void;
	/** Wait for fire-and-forget runtime.update() calls to land. */
	settle(): Promise<void>;
	lines(): readonly string[];
	cursorLine(): string | undefined;
	closed(): boolean;
	iconsValue(): string;
	timeoutValue(): number;
	triggerPercentValue(): number;
	minimumTokensValue(): number;
	maxRenderWidthValue(): number | `${number}%`;
	maxRenderHeightValue(): number | `${number}%`;
	themeName(): string | undefined;
	cleanup(): void;
}

let active: IsolatedRuntime | undefined;
afterEach(() => {
	active?.cleanup();
	active = undefined;
});

/** Register /pix against a mock host + isolated runtime and open its overlay. */
async function openOverlay(
	kb = getKeybindings(),
	// Header is tab bar, rule, sub-tabs, rule, search: leave room for a few setting rows.
	rows = 15,
	themes: string[] = [],
): Promise<Driver> {
	const iso = createIsolatedRuntime();
	active = iso;
	await iso.runtime.init();

	let overlay: Overlay | undefined;
	let closed = false;

	let commandHandler: ((args: string, ctx: unknown) => Promise<void>) | undefined;
	const pi = {
		registerCommand: (_name: string, spec: { handler: typeof commandHandler }) => {
			commandHandler = spec.handler;
		},
	} as unknown as ExtensionAPI;
	for (const key of ["pix-core", "pix-diagnostics", "pix-gate", "pix-footer"])
		once(pi, key, () => {});

	registerPixCommand(pi, iso.runtime);
	if (!commandHandler) throw new Error("/pix did not register");

	const theme: {
		name?: string;
		fg(c: string, t: string): string;
		bg(c: string, t: string): string;
		bold(t: string): string;
	} = {
		name: themes[0],
		fg: (_c: string, t: string) => t,
		bg: (_c: string, t: string) => t,
		bold: (t: string) => `<b>${t}</b>`,
	};
	const ctx = {
		ui: {
			theme,
			notify: () => {},
			...(themes.length && {
				getAllThemes: () => themes.map((name) => ({ name, path: undefined })),
				setTheme: (name: string) => {
					theme.name = name;
					return { success: true };
				},
			}),
			custom: async <T>(
				cb: (
					tui: { requestRender(): void; terminal?: { rows?: number } },
					th: typeof theme,
					kb: unknown,
					done: (v: T) => void,
				) => Overlay,
			): Promise<T | undefined> => {
				overlay = cb({ requestRender: () => {}, terminal: { rows } }, theme, kb, () => {
					closed = true;
				});
				return undefined;
			},
		},
	};

	await commandHandler("", ctx);
	if (!overlay) throw new Error("overlay was not constructed");
	const comp = overlay;

	return {
		feed: (data) => comp.handleInput(data),
		// Settings sub-tabs: Appearance → Footer → Behaviour.
		behaviour: () => {
			comp.handleInput("`");
			comp.handleInput("`");
		},
		// The overlay's cycle() fires `void runtime.update(...)` without awaiting;
		// yield to the event loop so the write lands before the test reads back.
		settle: () => new Promise((resolve) => setTimeout(resolve, 0)),
		lines: () => comp.render(52),
		cursorLine: () => comp.render(52).find((l) => l.includes("→")),
		closed: () => closed,
		// First row is Pretty/icons; read the live value through the runtime.
		iconsValue: () => iso.runtime.get(prettySection).icons,
		timeoutValue: () => iso.runtime.get(ioSection).timeoutSec,
		triggerPercentValue: () => iso.runtime.get(compactionSection).triggerPercent,
		minimumTokensValue: () => iso.runtime.get(compactionSection).minimumTokens,
		maxRenderWidthValue: () => iso.runtime.get(prettySection).maxRenderWidth,
		maxRenderHeightValue: () => iso.runtime.get(prettySection).maxRenderHeight,
		themeName: () => theme.name,
		cleanup: () => iso.cleanup(),
	};
}

// ── Tests ─────────────────────────────────────────────────────────────────────

for (const enc of ENCODINGS) {
	describe(`/pix overlay keys (${enc} encoding)`, () => {
		it("down arrow moves without changing the selected value", async () => {
			const d = await openOverlay();
			const first = d.cursorLine();
			const icons = d.iconsValue();
			expect(first).toBeDefined();
			d.feed(KEYS.down[enc]);
			await d.settle();
			expect(d.cursorLine()).not.toBe(first);
			expect(d.iconsValue()).toBe(icons);
		});

		it("configured select actions move and return to the same row", async () => {
			const kb = new KeybindingsManager(TUI_KEYBINDINGS, {
				"tui.select.down": "j",
				"tui.select.up": "k",
			});
			const d = await openOverlay(kb);
			const first = d.cursorLine();
			d.feed(KEYS.j[enc]);
			expect(d.cursorLine()).not.toBe(first);
			d.feed(KEYS.k[enc]);
			expect(d.cursorLine()).toBe(first);
		});

		it("right arrow cycles the first setting's value", async () => {
			const d = await openOverlay();
			const before = d.iconsValue();
			d.feed(KEYS.right[enc]);
			await d.settle();
			expect(d.iconsValue()).not.toBe(before);
		});

		it("left arrow cycles backward, undoing a right cycle", async () => {
			const d = await openOverlay();
			const before = d.iconsValue();
			d.feed(KEYS.right[enc]);
			await d.settle();
			d.feed(KEYS.left[enc]);
			await d.settle();
			expect(d.iconsValue()).toBe(before);
		});

		it("space and enter change the value like right arrow (standard /pix keys)", async () => {
			const d = await openOverlay();
			const before = d.iconsValue();
			d.feed(KEYS.right[enc]);
			await d.settle();
			const next = d.iconsValue();
			expect(next).not.toBe(before);
			for (const key of [KEYS.space[enc], KEYS.enter[enc]]) {
				d.feed(KEYS.left[enc]);
				await d.settle();
				expect(d.iconsValue()).toBe(before);
				d.feed(key);
				await d.settle();
				expect(d.iconsValue()).toBe(next);
			}
		});

		it("escape closes the overlay", async () => {
			const d = await openOverlay();
			d.feed(KEYS.escape[enc]);
			expect(d.closed()).toBe(true);
		});

		it("PageDown/PageUp page through overflow without closing", async () => {
			if (enc === "kitty") setKittyProtocolActive(true);
			try {
				const d = await openOverlay();
				const first = d.lines().join("\n");
				d.feed(KEYS.pageDown[enc]);
				const paged = d.lines().join("\n");
				expect(paged).not.toBe(first);
				expect(paged).toContain("PgUp/PgDn inspect");
				d.feed(KEYS.pageUp[enc]);
				expect(d.lines().join("\n")).toBe(first);
				expect(d.closed()).toBe(false);
			} finally {
				if (enc === "kitty") setKittyProtocolActive(false);
			}
		});

		it("configured cancel action closes the overlay", async () => {
			const kb = new KeybindingsManager(TUI_KEYBINDINGS, { "tui.select.cancel": "q" });
			const d = await openOverlay(kb);
			d.feed(KEYS.q[enc]);
			expect(d.closed()).toBe(true);
		});
	});
}

describe("/pix modal sizing", () => {
	it("exposes and updates width and height limits", async () => {
		const d = await openOverlay();
		d.feed(KEYS.down.legacy);
		d.feed(KEYS.down.legacy);
		d.feed(KEYS.down.legacy);
		expect(d.cursorLine()).toContain("max modal width");
		expect(d.maxRenderWidthValue()).toBe("65%");
		d.feed(KEYS.right.legacy);
		await d.settle();
		expect(d.maxRenderWidthValue()).toBe("70%");
		for (let i = 0; i < 5; i++) d.feed(KEYS.left.legacy);
		await d.settle();
		expect(d.maxRenderWidthValue()).toBe(120);
		expect(d.cursorLine()).toContain("120 cols");

		d.feed(KEYS.down.legacy);
		expect(d.cursorLine()).toContain("max modal height");
		expect(d.maxRenderHeightValue()).toBe("80%");
		d.feed(KEYS.left.legacy);
		await d.settle();
		expect(d.maxRenderHeightValue()).toBe("75%");
		for (let i = 0; i < 6; i++) d.feed(KEYS.right.legacy);
		await d.settle();
		expect(d.maxRenderHeightValue()).toBe(12);
		expect(d.cursorLine()).toContain("12 rows");
	});
});

describe("/pix network timeout", () => {
	it("exposes and updates the shared timeout row", async () => {
		const d = await openOverlay();
		d.behaviour();
		for (let i = 0; i < 4; i++) d.feed(KEYS.down.legacy);
		expect(d.cursorLine()).toContain("timeout (sec)");
		expect(d.timeoutValue()).toBe(30);
		d.feed(KEYS.right.legacy);
		await d.settle();
		expect(d.timeoutValue()).toBe(10);
	});
});

describe("/pix compaction floor", () => {
	it("rapid right presses each advance one step (no stale-read collapse)", async () => {
		const d = await openOverlay();
		d.behaviour();
		expect(d.cursorLine()).toContain("Trigger (% ctx)");
		expect(d.triggerPercentValue()).toBe(60);
		// Two presses before any settle — both must land: 60 → 65 → 70.
		d.feed(KEYS.right.legacy);
		d.feed(KEYS.right.legacy);
		await d.settle();
		expect(d.triggerPercentValue()).toBe(70);
	});

	it("down moves from trigger to minimum tokens without changing either number", async () => {
		const d = await openOverlay();
		d.behaviour();
		expect(d.cursorLine()).toContain("Trigger (% ctx)");
		const triggerPercent = d.triggerPercentValue();
		const minimumTokens = d.minimumTokensValue();
		d.feed(KEYS.down.legacy);
		await d.settle();
		expect(d.cursorLine()).toContain("Minimum tokens");
		expect(d.triggerPercentValue()).toBe(triggerPercent);
		expect(d.minimumTokensValue()).toBe(minimumTokens);
	});

	it("theme row cycles Pi themes through setTheme without touching pix.json", async () => {
		const d = await openOverlay(getKeybindings(), 24, ["dark", "light", "pix-nord"]);
		expect(d.cursorLine()).toMatch(/→ theme\s+dark/);
		const icons = d.iconsValue();
		d.feed(KEYS.right.legacy);
		expect(d.themeName()).toBe("light");
		d.feed(KEYS.left.legacy);
		d.feed(KEYS.left.legacy);
		expect(d.themeName()).toBe("pix-nord");
		expect(d.cursorLine()).toMatch(/→ theme\s+pix-nord/);
		expect(d.iconsValue()).toBe(icons);
	});

	it("offers 25k through 600k and defaults to 100k", async () => {
		const d = await openOverlay();
		d.behaviour();
		d.feed(KEYS.down.legacy);
		expect(d.cursorLine()).toContain("Minimum tokens");
		expect(d.cursorLine()).toContain("100k");
		expect(d.minimumTokensValue()).toBe(100_000);
		// 100k → 150k (next option up).
		d.feed(KEYS.right.legacy);
		await d.settle();
		expect(d.minimumTokensValue()).toBe(150_000);
		// Left steps back to 100k.
		d.feed(KEYS.left.legacy);
		await d.settle();
		expect(d.minimumTokensValue()).toBe(100_000);
		// Left again to 50k (the new low options are reachable).
		d.feed(KEYS.left.legacy);
		await d.settle();
		expect(d.minimumTokensValue()).toBe(50_000);
	});
});

describe("/pix overlay frame", () => {
	it("renders a titled rounded border around every settings row", async () => {
		const d = await openOverlay();
		const lines = d.lines();

		// Title is embedded in the top border: ╭─ Pix Settings ──────╮
		expect(lines[0]).toMatch(/^╭─ .*Pix Settings.* ─+╮$/);
		expect(lines.at(-1)).toMatch(/^╰─+╯$/);
		expect(lines.length).toBeGreaterThan(2);
		for (const line of lines.slice(1, -1)) expect(line).toMatch(/^│ .* │$/);
	});
});

describe("/pix overlay keys (guards)", () => {
	it("shift+k (Kitty) must not move the cursor", async () => {
		const d = await openOverlay();
		const first = d.cursorLine();
		d.feed("\u001b[107;2u"); // shift+k
		expect(d.cursorLine()).toBe(first);
	});

	it("unbound letters neither move, cycle, nor close", async () => {
		const d = await openOverlay();
		const first = d.cursorLine();
		const icons = d.iconsValue();
		for (const key of ["h", "l", "x", "\u001b[104u", "\u001b[108u", "\u001b[120u"]) d.feed(key);
		await d.settle();
		expect(d.cursorLine()).toBe(first);
		expect(d.iconsValue()).toBe(icons);
		expect(d.closed()).toBe(false);
	});
});

describe("/pix settings filter", () => {
	it("/ searches every sub-tab, esc clears the query, a second esc closes", async () => {
		const d = await openOverlay(getKeybindings(), 40);
		d.feed("/");
		for (const ch of "timeout") d.feed(ch);
		// Network lives on the Behaviour sub-tab; the filter finds it from Appearance.
		expect(d.cursorLine()).toContain("timeout");
		expect(d.lines().join("\n")).not.toContain("icons");
		d.feed("\r"); // keep the filter; keys act on rows again
		d.feed("\u001b[C");
		await d.settle();
		expect(d.timeoutValue()).not.toBe(ioSection.defaults.timeoutSec);
		d.feed("\u001b");
		expect(d.closed()).toBe(false);
		expect(d.lines().join("\n")).toContain("icons");
		d.feed("\u001b");
		expect(d.closed()).toBe(true);
	});

	it("shows a no-match line instead of an empty list", async () => {
		const d = await openOverlay(getKeybindings(), 40);
		d.feed("/");
		for (const ch of "zzz") d.feed(ch);
		expect(d.lines().join("\n")).toContain('no match for "zzz"');
		d.feed("\u001b[B"); // ↓ on an empty list must not throw
	});
});

describe("/pix tabs", () => {
	const TAB = { legacy: "\t", kitty: "\u001b[9u" } as const;
	const SHIFT_TAB = { legacy: "\u001b[Z", kitty: "\u001b[9;2u" } as const;

	for (const enc of ENCODINGS) {
		it(`tab switches top tabs, backtick switches Settings sub-tabs (${enc})`, async () => {
			if (enc === "kitty") setKittyProtocolActive(true);
			try {
				const d = await openOverlay(getKeybindings(), 60);
				expect(d.lines()[1]).toMatch(/<b> {2}Settings {2}<\/b>.* {2}Binaries {2}/);
				// A ─ rule separates the top tabs from the ●/○ sub-tab chips.
				expect(d.lines()[2]).toMatch(/│ ─+ │/);
				expect(d.lines()[3]).toMatch(/● <b>Appearance<\/b>.*○ Footer.*○ Behaviour/);
				expect(d.lines()[3]).not.toMatch(/Appearance.*│.*Footer/);
				d.feed(enc === "kitty" ? "\u001b[96u" : "`");
				expect(d.lines()[3]).toMatch(/● <b>Footer<\/b>/);
				expect(d.lines().join("\n")).toMatch(/mode\s+show/);
				d.feed("`");
				expect(d.lines()[3]).toMatch(/● <b>Behaviour<\/b>/);
				expect(d.lines().join("\n")).toMatch(/Trigger \(% ctx\)/);
				d.feed("`");
				expect(d.lines()[3]).toMatch(/● <b>Appearance<\/b>/);
				d.feed(TAB[enc]);
				expect(d.lines()[1]).toMatch(/ {2}Settings {2}.*<b> {2}Binaries {2}<\/b>/);
				d.feed(TAB[enc]);
				expect(d.lines()[1]).toMatch(/<b> {2}Settings {2}<\/b>/);
				d.feed(SHIFT_TAB[enc]);
				expect(d.lines()[1]).toMatch(/<b> {2}Binaries {2}<\/b>/);
			} finally {
				if (enc === "kitty") setKittyProtocolActive(false);
			}
		});
	}

	it("Binaries tab lists catalog rows with a status glyph + text without creating binary.json", async () => {
		const d = await openOverlay(getKeybindings(), 60);
		d.feed(SHIFT_TAB.legacy);
		const text = d.lines().join("\n");
		expect(text).toMatch(/binary\.json · unset = automatic/);
		// Every visible row: cursor slot, glyph, name, then detail text.
		const row = /│ [→ ] \S+\s+(rtk|hunk|git|aria2c|bash)\s+\S/;
		expect(text).toMatch(row);
		// Overrides-only file: listing the catalog never creates it.
		expect(active && existsSync(join(active.agentDir, "binary.json"))).toBe(false);
	});

	it("Binaries rows stay one line each; the selected row's users show in the fixed detail line", async () => {
		const d = await openOverlay(getKeybindings(), 60);
		d.feed(SHIFT_TAB.legacy);
		const before = d.lines();
		const detail = /│ \S+ used by [\w-]+(, [\w-]+)*\s*│/;
		expect(before.join("\n")).toMatch(detail);
		d.feed(KEYS.down.legacy);
		const after = d.lines();
		expect(after.length).toBe(before.length);
		expect(after.join("\n")).toMatch(detail);
		// No per-row expansion: the cursor sits on the next list line, and no
		// "used by" line appears inside the list.
		const cursorAt = (ls: readonly string[]) => ls.findIndex((l) => /│ → /.test(l));
		expect(cursorAt(after)).toBe(cursorAt(before) + 1);
		expect(after.filter((l) => /used by/.test(l)).length).toBe(1);
	});

	it("↑ from the first row on a short terminal moves to the last Other platforms row", async () => {
		const d = await openOverlay(getKeybindings(), 20);
		d.feed(SHIFT_TAB.legacy);
		expect(d.lines().join("\n")).not.toMatch(/Other platforms/);
		d.feed(KEYS.up.legacy);
		// The last other-platform row differs per host OS, so match its shape, not a name.
		const lines = d.lines();
		const cursor = lines.findIndex((l) => /│ → /.test(l));
		expect(lines[cursor]).toMatch(/│ → ○\s+[\w-]+\s+\S/);
		expect(lines[cursor + 1]).toMatch(/^│\s+│$/);
	});

	it("/ filters the Binaries list; esc clears the filter before it closes the overlay", async () => {
		const d = await openOverlay(getKeybindings(), 40);
		d.feed(SHIFT_TAB.legacy);
		d.feed("/");
		for (const ch of "ssh") d.feed(ch);
		// One status glyph, then the name. The "Other platforms" header has no glyph.
		const rows = () => d.lines().filter((l) => /│ [→ ] \S{1,2}\s+[\w-]+\s{2}/.test(l));
		expect(rows().every((l) => /ssh|scp|sftp|sshpass/.test(l))).toBe(true);
		d.feed("\r");
		d.feed("\u001b");
		expect(d.closed()).toBe(false);
		expect(rows().length).toBeGreaterThan(3);
		d.feed("\u001b");
		expect(d.closed()).toBe(true);
	});

	it("e edits a path into binary.json; d resets it to automatic", async () => {
		const d = await openOverlay(getKeybindings(), 60);
		d.feed(SHIFT_TAB.legacy);
		d.feed("e");
		expect(d.lines().join("\n")).toMatch(/path: /);
		// Clear the prefilled value, type a path, save.
		d.feed("\u0015"); // ctrl+u
		for (const ch of "/opt/x/tool") d.feed(ch);
		d.feed("\r");
		const iso = active as IsolatedRuntime;
		const doc = () => JSON.parse(readFileSync(join(iso.agentDir, "binary.json"), "utf-8"));
		const firstName = Object.keys(doc()).find((k) => doc()[k] === "/opt/x/tool");
		expect(firstName).toBeDefined();
		d.feed("d");
		expect(doc()).toEqual({ $version: 1 });
		expect(d.closed()).toBe(false);
	});

	it("esc inside the path editor cancels the edit, not the overlay", async () => {
		const d = await openOverlay(getKeybindings(), 60);
		d.feed(SHIFT_TAB.legacy);
		d.feed("e");
		d.feed("\u001b");
		expect(d.closed()).toBe(false);
		d.feed("\u001b");
		expect(d.closed()).toBe(true);
	});
});
