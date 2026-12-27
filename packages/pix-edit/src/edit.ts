import { MAX_RENDER_LINES } from "@xynogen/pix-pretty/config";
import type { ToolContext } from "@xynogen/pix-pretty/context";
import { parseDiff } from "@xynogen/pix-pretty/diff";
import {
	diffThemeCacheKey,
	renderDiffSummary,
	renderSplit,
	resolveDiffColors,
	summarize,
} from "@xynogen/pix-pretty/diff-render";
import { bodyLine, bodyText } from "@xynogen/pix-pretty/frame";
import { lang } from "@xynogen/pix-pretty/lang";
import { dotJoin, renderTitle } from "@xynogen/pix-pretty/render-row";
import { isTextContent, setResultDetails } from "@xynogen/pix-pretty/result";
import { toolCallRenderer, toolCardRenderer } from "@xynogen/pix-pretty/tool-card";
import type {
	EditOperation,
	EditParams,
	EditRenderState,
	PiPrettyApi,
	ToolFactory,
	ToolResultLike,
} from "@xynogen/pix-pretty/types";
import { fillToolBackground, terminalWidth } from "@xynogen/pix-pretty/utils";
import { isAbortError } from "@xynogen/pix-runtime/abort";
import { getErrorMessage } from "@xynogen/pix-runtime/errors";
import {
	type EditInput,
	editPath,
	editSchema,
	editText,
	existingPath,
	type HashParams,
	prepareEditArguments,
} from "@xynogen/pix-runtime/files";
import type {
	AgentToolUpdateCallback,
	EditToolInput,
	ExtensionContext,
} from "@xynogen/pix-runtime/host";

export {
	editPath,
	freshAnchors,
	prepareEditArguments,
	prepareHashArguments,
} from "@xynogen/pix-runtime/files";

// ── Helpers ────────────────────────────────────────────────────────────

export function getEditOperations(input: EditParams): EditOperation[] {
	if (Array.isArray(input?.edits)) {
		return input.edits
			.map((e) => ({
				oldText:
					typeof e?.oldText === "string"
						? e.oldText
						: typeof e?.old_text === "string"
							? e.old_text
							: "",
				newText:
					typeof e?.newText === "string"
						? e.newText
						: typeof e?.new_text === "string"
							? e.new_text
							: "",
			}))
			.filter((e) => e.oldText && e.oldText !== e.newText);
	}
	const oldText =
		typeof input?.oldText === "string"
			? input.oldText
			: typeof input?.old_text === "string"
				? input.old_text
				: "";
	const newText =
		typeof input?.newText === "string"
			? input.newText
			: typeof input?.new_text === "string"
				? input.new_text
				: "";
	return oldText && oldText !== newText ? [{ oldText, newText }] : [];
}

export function summarizeEditOperations(operations: EditOperation[]) {
	const diffs = operations.map((e) => parseDiff(e.oldText, e.newText));
	const totalAdded = diffs.reduce((sum, d) => sum + d.added, 0);
	const totalRemoved = diffs.reduce((sum, d) => sum + d.removed, 0);
	return {
		diffs,
		totalAdded,
		totalRemoved,
		summary: summarize(totalAdded, totalRemoved),
	};
}

// ── Tool ───────────────────────────────────────────────────────────────

export function registerEditTool(
	pi: PiPrettyApi,
	createEditTool: ToolFactory<EditToolInput>,
	ctx: ToolContext,
	trackInvalidator: (id: string, inv: () => void) => void,
): void {
	const { cwd, sp, TextComponent } = ctx;
	const origEdit = createEditTool(cwd);

	pi.registerTool({
		...origEdit,
		name: "edit",
		description:
			"Try hash anchors {op,pos,end?,lines} from read first. Only after a hash-anchor edit fails, use exact text {oldText,newText} from current source; oldText must match once. Never mix formats. All edits target the original file and must not overlap. Hash ops: replace, insert_before, insert_after. Empty lines or newText delete. Insertions may touch range boundaries, not interiors. Same-gap inserts follow input order. Use write for empty files or complete rewrites.",
		parameters: editSchema,
		promptSnippet: "Edit with hash anchors first; exact text only after failure",
		promptGuidelines: [
			'For edit, try hash anchors from read first. Only if the hash-anchor edit fails, fall back to oldText/newText. If the file changed, read the affected region again before using current source text; never guess anchors or overwrite unseen changes. After a failed or partial edit, load read_skills(name="pix-edit", full=true).',
		],
		prepareArguments: prepareEditArguments,
		constrainedSampling: { type: "json_schema", strict: "prefer" },
		renderShell: "self",

		async execute(
			_tid: string,
			params: EditInput,
			sig: AbortSignal | undefined,
			_upd: AgentToolUpdateCallback<unknown> | undefined,
			toolCtx: ExtensionContext,
		) {
			const fp = typeof params?.path === "string" ? params.path : "";
			let operations: Array<EditOperation & { editLine: number }> = [];
			const fileLang = lang(fp);

			let result: ToolResultLike;
			try {
				if (!fp) throw new Error("path must be a nonempty string");
				const base = toolCtx?.cwd || cwd;
				const absolutePath = existingPath(fp, base);
				const applied = await editText(absolutePath, params, undefined, sig);
				operations = applied.ops;
				// Name the real file when another spelling of the path matched.
				const edited = absolutePath === editPath(fp, base) ? fp : absolutePath;
				const text = `Edited ${edited}: ${operations.length} operations.`;
				result = {
					content: [
						{
							type: "text",
							text: applied.fresh ? `${text}\nCurrent anchors:\n${applied.fresh}` : text,
						},
					],
					details: undefined,
				};
			} catch (error) {
				const text = getErrorMessage(error);
				if (isAbortError(error, sig)) throw error;
				return {
					content: [{ type: "text" as const, text }],
					details: {
						_type: "editInfo" as const,
						summary: "failed",
						editLine: 0,
						oldContent: operations[0]?.oldText ?? "",
						newContent: operations[0]?.newText ?? "",
						language: fileLang,
						filePath: fp,
					},
					isError: true,
				};
			}

			if (operations.length === 0) return result;

			const { diffs, summary } = summarizeEditOperations(operations);

			if (operations.length === 1) {
				const op0 = operations[0];
				if (!op0) return result;
				setResultDetails(result, {
					_type: "editInfo",
					summary,
					editLine: op0.editLine,
					oldContent: op0.oldText,
					newContent: op0.newText,
					language: fileLang,
					filePath: fp,
				});
				return result;
			}

			setResultDetails(result, {
				_type: "multiEditInfo",
				summary,
				editCount: operations.length,
				diffLineCount: diffs.reduce((sum, d) => sum + d.lines.length, 0),
				ops: operations.map((op) => ({
					oldContent: op.oldText,
					newContent: op.newText,
					language: fileLang,
					filePath: fp,
					editLine: op.editLine,
				})),
			});
			return result;
		},

		renderCall: toolCallRenderer<EditParams & Partial<HashParams>, EditRenderState>(
			TextComponent,
			(args, theme, renderCtx) => {
				const fp = args?.path ?? args?.file_path ?? "";
				const operations = getEditOperations(args);
				const hdr = `${renderTitle(theme, "edit", renderCtx)} ${theme.fg("dim", sp(fp))}`;

				if (Array.isArray(args.edits) && args.edits.some((edit) => "pos" in edit))
					return fillToolBackground(
						dotJoin([hdr, theme.fg("muted", `${args.edits.length} operations`)]),
					);
				if (operations.length === 0) return fillToolBackground(hdr);

				const { summary } = summarizeEditOperations(operations);
				const coloredSummary = renderDiffSummary(summary, theme);
				const paint = (s: string) => theme.fg("muted", s);
				const suffix = dotJoin(
					[
						hdr,
						operations.length > 1 && theme.fg("muted", `${operations.length} edits`),
						theme.fg("muted", "estimate"),
						coloredSummary,
					],
					paint,
				);
				return fillToolBackground(suffix);
			},
		),

		renderResult: toolCardRenderer<Record<string, unknown>, EditRenderState>(TextComponent, {
			name: "edit",
			owns: (d) => d?._type === "editInfo" || d?._type === "multiEditInfo",
			collapsed(d) {
				const summary =
					d?._type === "editInfo"
						? (d.summary as string)
						: d?._type === "multiEditInfo"
							? dotJoin([`${d.editCount} edits`, String(d.summary)])
							: "edited";
				let filePath = "";
				if (d?._type === "editInfo") filePath = String(d.filePath ?? "");
				else if (d?._type === "multiEditInfo") {
					const ops = d.ops as Array<Record<string, unknown>> | undefined;
					filePath = String(ops?.[0]?.filePath ?? "");
				}
				return { target: sp(filePath), summary };
			},
			body({ d, result, text, theme, ctx: renderCtx }) {
				// Single edit — full split diff
				if (d?._type === "editInfo") {
					const key = `ed:${diffThemeCacheKey(theme)}:${terminalWidth()}:${d.summary}:${(d.oldContent as string).length}:${(d.newContent as string).length}:${d.language ?? ""}`;
					if (renderCtx.toolCallId) trackInvalidator(renderCtx.toolCallId, renderCtx.invalidate);
					if (renderCtx.state._edk !== key) {
						renderCtx.state._edk = key;
						// ponytail: call already shows `edit <file> <summary>`; don't repeat summary+loc header — gutter carries absolute line
						renderCtx.state._edt = bodyText(theme.fg("muted", "rendering diff…"), theme);
						const dc = resolveDiffColors(theme);
						const diff = parseDiff(
							d.oldContent as string,
							d.newContent as string,
							3,
							d.editLine as number,
						);
						renderSplit(diff, d.language as string | undefined, MAX_RENDER_LINES, dc)
							.then((rendered) => {
								if (renderCtx.state._edk !== key) return;
								renderCtx.state._edt = rendered;
								renderCtx.invalidate();
							})
							.catch(() => {
								if (renderCtx.state._edk !== key) return;
								renderCtx.state._edt = bodyText(String(d.summary), theme);
								renderCtx.invalidate();
							});
					}
					text.setText(renderCtx.state._edt ?? bodyText(String(d.summary), theme));
					return undefined;
				}

				// Multi-edit — stacked diffs
				if (d?._type === "multiEditInfo") {
					const key = `med:${diffThemeCacheKey(theme)}:${terminalWidth()}:${d.summary}:${d.editCount}:${d.diffLineCount}`;
					if (renderCtx.toolCallId) trackInvalidator(renderCtx.toolCallId, renderCtx.invalidate);
					if (renderCtx.state._edk !== key) {
						renderCtx.state._edk = key;
						// ponytail: call already shows summary; render diffs directly
						renderCtx.state._edt = bodyText(theme.fg("muted", "rendering diff…"), theme);
						const dc = resolveDiffColors(theme);
						Promise.all(
							(
								d.ops as Array<{
									oldContent: string;
									newContent: string;
									language?: string;
									editLine?: number;
								}>
							).map((op) => {
								const diff = parseDiff(op.oldContent, op.newContent, 3, op.editLine ?? 0);
								return renderSplit(diff, op.language, MAX_RENDER_LINES, dc);
							}),
						)
							.then((rendered) => {
								if (renderCtx.state._edk !== key) return;
								const body = rendered.join(`\n${bodyLine(theme.fg("muted", "···"), theme)}\n`);
								renderCtx.state._edt = body;
								renderCtx.invalidate();
							})
							.catch(() => {
								if (renderCtx.state._edk !== key) return;
								renderCtx.state._edt = bodyText(`${d.editCount} edits ${d.summary}`, theme);
								renderCtx.invalidate();
							});
					}
					text.setText(
						renderCtx.state._edt ?? bodyText(`${d.editCount} edits ${d.summary}`, theme),
					);
					return undefined;
				}

				const fallback = result.content?.[0];
				const fallbackText = fallback && isTextContent(fallback) ? fallback.text : "edited";
				text.setText(
					fillToolBackground(bodyText(theme.fg("dim", String(fallbackText).slice(0, 120)), theme)),
				);
				return undefined;
			},
		}),
	});
}
