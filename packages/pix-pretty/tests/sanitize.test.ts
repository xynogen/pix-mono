import { describe, expect, it } from "bun:test";
import { showOverlay } from "../src/gate-overlay.ts";
import { codeBlock, dialogUI } from "../src/host-ui.ts";
import { keepSgr, plainLine, showControls, stripEscapes, visibleText } from "../src/sanitize.ts";
import { normalizeShellText } from "../src/shell-tool.ts";

const LEAKS = {
	charset: "\x1b(B",
	keypad: "\x1b=",
	save: "\x1b7",
	restore: "\x1b8",
	reset: "\x1bc",
	dcs: "\x1bPpayload\x1b\\",
	apc: "\x1b_Gpayload\x1b\\",
	piCursor: "\x1b_pi:c\x07",
	osc: "\x1b]0;title\x07",
	link: "\x1b]8;;http://x\x1b\\",
	deviceQuery: "\x1b[>q",
	cursorStyle: "\x1b[2 q",
	eraseChars: "\x1b[3X",
	row: "\x1b[4d",
	deleteChars: "\x1b[P",
	insertLines: "\x1b[L",
	region: "\x1b[1;5r",
	keyboard: "\x1b[>1u",
	modifyKeys: "\x1b[>4;2m",
	c1Csi: "\x9b2J",
	c1Osc: "\x9d0;title\x9c",
	backspace: "\b",
	bell: "\x07",
};

describe("sanitizer", () => {
	it.each(Object.entries(LEAKS))("drops %s", (_name, sequence) => {
		expect(keepSgr(`a${sequence}b`)).toBe("ab");
		expect(stripEscapes(`a${sequence}b`)).toBe("ab");
		expect(normalizeShellText(`a${sequence}b`)).toBe("ab");
		expect(plainLine(`a${sequence}b`).replaceAll(" ", "")).toBe("ab");
	});

	it("keeps SGR, tabs and newlines in keepSgr", () => {
		const text = "\x1b[1;38:5:49ma\x1b[m\t\n";
		expect(keepSgr(text)).toBe(text);
		expect(stripEscapes(text)).toBe("a\t\n");
		expect(plainLine(`${text}\r`)).toBe("a   ");
	});

	it("leaves no ESC behind from stray or unterminated introducers", () => {
		expect(keepSgr("\x1b\x1b]x\x07[2J")).toBe("[2J");
		expect(keepSgr("a\x07\x1b[31mb")).toBe("a\x1b[31mb");
		expect(keepSgr("a\x1b]0;never closed\nb")).toBe("a0;never closed\nb");
		expect(keepSgr("a\x1b")).toBe("a");
	});

	it("removes a multi-line DCS payload from shell output", () => {
		expect(normalizeShellText("a\x1bPq\n#0;2\n\x1b\\b")).toBe("ab");
	});
});

describe("text under approval", () => {
	// OSC opened on one line and closed on another must not swallow the lines between.
	const attack = "echo '\x1b]'; echo HIDDEN; echo '\x07ok'";
	const shown = "echo '\\x1b]'; echo HIDDEN; echo '\\x07ok'";

	it("shows controls and bidi characters instead of deleting them", () => {
		expect(showControls(attack)).toBe(shown);
		expect(showControls("a\r\u202eb\t\n\x9b")).toBe("a\\x0d\\u202eb\t\n\\x9b");
		expect(visibleText("\x1b[31ma\x1b[0m\r\nb")).toBe("a\nb");
		expect(codeBlock(attack)).toBe(`\`\`\`\n${shown}\n\`\`\``);
	});

	it("makes plain dialogs safe in the terminal", async () => {
		const seen: string[] = [];
		const ui = dialogUI({
			mode: "tui",
			ui: {
				select: async (title: string, _options: string[]) => void seen.push(title) as undefined,
				input: async (title: string, _placeholder?: string) => void seen.push(title) as undefined,
				confirm: async (title: string, message: string) => seen.push(title, message) > 0,
			},
		});
		await ui.select("a\x1b[2J", []);
		await ui.input("b\x07");
		await ui.confirm("c\u202e", attack);
		expect(seen).toEqual(["a\\x1b[2J", "b\\x07", "c\\u202e", shown]);
	});

	it("makes the overlay title and body safe", async () => {
		let rows = "";
		const theme = {
			fg: (_c: string, text: string) => text,
			bg: (_c: string, text: string) => text,
			bold: (text: string) => text,
		};
		await showOverlay(
			{
				custom: async (factory) => {
					const view = factory({ requestRender() {} }, theme, undefined, () => {});
					rows = view.render(100).join("\n");
					return { action: "denied" } as never;
				},
			},
			{ mode: "confirm", title: "T\x1b]0;x\x07", body: ["B\x1b[2J"] },
		);
		expect(rows).toContain("T\\x1b]0;x\\x07");
		expect(rows).toContain("B\\x1b[2J");
	});
});
