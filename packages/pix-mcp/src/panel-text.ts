/** panel-text.ts — terminal-safe text for the MCP panels: strip control codes, read typed keys. */

import { keepSgr, plainLine } from "@xynogen/pix-pretty/sanitize";
import { decodeKittyPrintable } from "@xynogen/pix-pretty/tui";

/** One line of untrusted text (server names, errors, paths): no escapes, no controls. */
export function sanitizeDisplayText(text: string | null | undefined): string {
	return plainLine(text ?? "")
		.replace(/\s+/g, " ")
		.trim();
}

/**
 * A panel row we styled ourselves: keep our SGR styling, drop every other sequence, and
 * turn other control characters into spaces. Newlines stay: tool rows embed them as
 * hang-indent wrap points that frameModal splits on.
 */
export function sanitizeRowContent(content: string): string {
	return keepSgr(content.replace(/\t/g, " "), " ");
}

function isPrintableCharacter(value: string): boolean {
	const characters = [...value];
	if (characters.length !== 1) return false;
	const codePoint = characters[0]?.codePointAt(0);
	return (
		codePoint !== undefined &&
		codePoint >= 32 &&
		codePoint !== 127 &&
		!(codePoint >= 128 && codePoint <= 159)
	);
}

/**
 * The typed character for a key event, or undefined for a non-printable key. Kitty CSI-u
 * keys decode first (`decodeKittyPrintable`); the length check is the legacy-terminal path.
 */
export function printableChar(data: string): string | undefined {
	const decoded = decodeKittyPrintable(data);
	if (decoded !== undefined && isPrintableCharacter(decoded)) return decoded;
	if (isPrintableCharacter(data)) return data;
	return undefined;
}
