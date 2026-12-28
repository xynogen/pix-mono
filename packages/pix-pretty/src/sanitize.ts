/** The one owner of "make untrusted text safe for the terminal". */

// One token is a whole escape sequence (group 1) or one stray control character.
// String sequences (OSC, DCS, APC, PM, SOS) come first, then CSI, then every other ESC
// form (charset, keypad, ESC 7/8, ESC c). An unterminated one loses its introducer only.
const TOKEN =
	/((?:\x1b[\]P_^X]|[\x90\x98\x9d-\x9f])(?:[^\x07\x1b\x90\x98\x9c-\x9f]|\x1b\x1b)*(?:\x07|\x9c|\x1b\\)|(?:\x1b\[|\x9b)[0-?]*[ -/]*[@-~]|\x1b[ -/]*[0-~])|[\x00-\x08\x0b-\x1f\x7f-\x9f]/g;
const SGR = /\x1b\[[0-9;:]*m/g;
const IS_SGR = /^\x1b\[[0-9;:]*m$/;

/**
 * Keep colors and styles (SGR), tabs and newlines; drop every other escape sequence,
 * OSC 8 links and Kitty images included. A stray control character becomes `control`.
 */
export function keepSgr(text: string, control = ""): string {
	return text.replace(TOKEN, (_token, sequence: string | undefined) => {
		if (sequence === undefined) return control;
		return IS_SGR.test(sequence) ? sequence : "";
	});
}

/** Plain text that keeps tabs and newlines, for matching and copying rendered output. */
export function stripEscapes(text: string): string {
	return keepSgr(text).replace(SGR, "");
}

// C0 (not tab or newline), DEL, C1, and the separator and bidi controls that reorder text.
const UNSAFE = /[\x00-\x08\x0b-\x1f\x7f-\x9f\u061c\u200e\u200f\u2028-\u202e\u2066-\u2069]/g;

/** For text under approval: nothing is deleted, each control shows as \xNN or \uNNNN. */
export function showControls(text: string): string {
	return text.replace(UNSAFE, (char) => {
		const code = char.charCodeAt(0);
		const hex = code.toString(16).padStart(code < 0x100 ? 2 : 4, "0");
		return `\\${code < 0x100 ? "x" : "u"}${hex}`;
	});
}

/** Untrusted prompt titles and bodies: colors are dropped, the rest is shown. */
export function visibleText(text: string): string {
	return showControls(text.replace(SGR, "").replace(/\r$/gm, ""));
}

/** One line: no escapes, no control characters. Spacing is not collapsed or trimmed. */
export function plainLine(text: string): string {
	return keepSgr(text, " ")
		.replace(SGR, "")
		.replace(/[\t\n]/g, " ");
}
