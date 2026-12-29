import { Text, truncateToWidth, visibleWidth, wrapTextWithAnsi } from "@earendil-works/pi-tui";
import { type ExpandHintCtx, expandHint } from "./frame.ts";
import { hlBlock } from "./highlight.ts";
import type { renderRow } from "./render-row.ts";
import { showControls } from "./sanitize.ts";
import { fadePaint, fadeRowsOf, fadeText } from "./text.ts";
import type { ThemeLike } from "./types.ts";

/** Renderer context: render state, expand key, and whether streamed arguments are complete. */
type PreviewCtx = ExpandHintCtx & {
	state: Record<string, unknown>;
	invalidate: () => void;
	expanded?: boolean;
	executionStarted?: boolean;
};

const HEREDOC = /<<-?[ \t]*(['"]?)(\w+)\1/;

/** The script language a heredoc line feeds: from the interpreter or the target file name. */
function heredocLanguage(line: string): "python" | "ts" | undefined {
	if (/\bpython3?\b|\.py\b/.test(line)) return "python";
	if (/\b(node|bun|deno)\b|\.[cm]?[jt]s\b/.test(line)) return "ts";
	return undefined;
}

/**
 * Cut a shell command so that each Python or JS heredoc body can be colored in its language.
 * `language` is absent for shell text. The segments joined with "\n" give the command back.
 */
export function heredocSegments(command: string): { code: string; language?: "python" | "ts" }[] {
	const lines = command.split("\n");
	const segments: { code: string; language?: "python" | "ts" }[] = [];
	let shellFrom = 0;
	for (let i = 0; i < lines.length; i++) {
		const tag = HEREDOC.exec(lines[i] ?? "")?.[2];
		if (!tag) continue;
		const end = lines.findIndex((line, at) => at > i && line.trim() === tag);
		if (end < 0) break;
		const language = heredocLanguage(lines[i] ?? "");
		if (language && end > i + 1) {
			segments.push({ code: lines.slice(shellFrom, i + 1).join("\n") });
			segments.push({ code: lines.slice(i + 1, end).join("\n"), language });
			shellFrom = end;
		}
		// A heredoc body is data: a `<<` inside it starts nothing.
		i = end;
	}
	segments.push({ code: lines.slice(shellFrom).join("\n") });
	return segments;
}

/** For approval-gated cards: no fold before the final result, so the user reads it all. */
export function unfoldPending<C extends { expanded?: boolean; isPartial?: boolean }>(ctx: C): C {
	return { ...ctx, expanded: ctx.expanded || ctx.isPartial === true };
}

/** Body column: under the tool name (2-col status glyph + space). */
const BODY_INDENT = 3;

export function commandPreview(
	header: string,
	code: string,
	language: string | undefined,
	theme: Pick<ThemeLike, "fg">,
	ctx: PreviewCtx,
) {
	const { state, invalidate, expanded = false } = ctx;
	if (ctx.executionStarted === false) language = undefined;
	code = showControls(code);
	type Slot = { code: string; language: string | undefined; theme: typeof theme; styled: string };
	let slot = state.commandPreview as Slot | undefined;
	if (!slot || slot.code !== code || slot.language !== language || slot.theme !== theme) {
		slot = { code, language, theme, styled: language ? theme.fg("dim", code) : code };
		state.commandPreview = slot;
		const pending = slot;
		if (language) {
			const shell = language;
			const parts = shell === "bash" || shell === "powershell" ? heredocSegments(code) : [];
			const highlighted =
				parts.length > 1
					? Promise.all(
							parts.map((part) => hlBlock(part.code, part.language ?? shell, theme)),
						).then((blocks) => blocks.flat())
					: hlBlock(code, shell, theme);
			void highlighted.then(
				(lines) => {
					if (state.commandPreview !== pending) return;
					const styled = lines.join("\n");
					if (pending.styled === styled) return;
					pending.styled = styled;
					invalidate();
				},
				() => {
					/* Plain text remains available if highlighting fails. */
				},
			);
		}
	}
	const current = slot;
	let replacement: string | undefined;
	const text = new Text("", 0, 0);
	let memo:
		| { width: number; styled: string; replacement: string | undefined; lines: readonly string[] }
		| undefined;
	const layout = (width: number): readonly string[] => {
		if (replacement !== undefined) {
			text.setText(replacement);
			return replacement ? text.render(width) : [];
		}
		const separator = theme.fg("muted", " · ");
		if (!code.includes("\n") && visibleWidth(header) + 3 + visibleWidth(code) <= width) {
			text.setText(`${header}${separator}${current.styled}`);
			return text.render(width);
		}
		// ponytail: preserve shell syntax with native wrapping; use a parser only for semantic formatting.
		const padding = " ".repeat(BODY_INDENT);
		const lines = wrapTextWithAnsi(current.styled, Math.max(1, width - BODY_INDENT));
		const shown = expanded ? lines : fadeRowsOf(lines.slice(0, 17), theme, 16);
		return [
			truncateToWidth(`${header}${separator}`, width, "…"),
			...shown.map((line) => `${padding}${line}`),
			...(shown.length < lines.length
				? [
						`${theme.fg("muted", `${padding}… +${lines.length - shown.length} lines `)}${expandHint(theme, ctx)}`,
					]
				: []),
		];
	};
	return {
		setText(value: string) {
			replacement = value;
		},
		getText: () => replacement ?? `${header}${theme.fg("muted", " · ")}${current.styled}`,
		invalidate() {
			memo = undefined;
			text.invalidate();
		},
		render(width: number): readonly string[] {
			if (
				memo?.width === width &&
				memo.styled === current.styled &&
				memo.replacement === replacement
			)
				return memo.lines;
			const lines = layout(width);
			memo = { width, styled: current.styled, replacement, lines };
			return lines;
		},
	};
}

export function collapsedCommandRow(
	header: string,
	command: string,
	theme: Pick<ThemeLike, "fg"> & Pick<Parameters<typeof renderRow>[0], "colors" | "style">,
) {
	const plain = command.replace(/\s+/g, " ").trim();
	const prefix = `${header}${theme.fg("muted", " · ")}`;
	let text = `${prefix}${theme.fg("dim", plain)}`;
	let replaced = false;
	const replacementText = new Text("", 0, 0);
	let memo:
		| { width: number; text: string; replaced: boolean; lines: readonly string[] }
		| undefined;
	return {
		setText(value: string) {
			text = value;
			replaced = true;
		},
		getText: () => text,
		invalidate() {
			memo = undefined;
			replacementText.invalidate();
		},
		render(width: number): readonly string[] {
			if (memo?.width === width && memo.text === text && memo.replaced === replaced)
				return memo.lines;
			if (replaced) {
				replacementText.setText(text);
				const lines = text ? replacementText.render(width) : [];
				memo = { width, text, replaced, lines };
				return lines;
			}
			const room = width - visibleWidth(prefix);
			const lines = [
				room > 0
					? `${prefix}${fadeText(plain, room, fadePaint(theme))}`
					: truncateToWidth(prefix, width, "…"),
			];
			memo = { width, text, replaced, lines };
			return lines;
		},
	};
}
