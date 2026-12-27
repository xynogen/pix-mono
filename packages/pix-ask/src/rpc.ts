import type { ExtensionUIContext } from "@xynogen/pix-runtime/host";
import type { Params } from "./schema.ts";
import { SENTINEL_FREEFORM, SENTINEL_NEXT } from "./schema.ts";
import type { QuestionAnswer, QuestionnaireResult } from "./types.ts";

// ── RPC / non-TUI fallback ─────────────────────────────────────────────
// Used in RPC (including ACP) and headless modes, where ctx.ui.custom() is unavailable.
// Only select() is used for choosing: some RPC clients (pi-acp) do not implement input().

export async function rpcFallback(
	ui: Pick<ExtensionUIContext, "select" | "input">,
	params: Params,
	signal?: AbortSignal,
): Promise<QuestionnaireResult> {
	const answers: QuestionAnswer[] = [];
	let cancelled = false;
	let answerInChat: string | undefined;

	for (let i = 0; i < params.questions.length; i++) {
		if (signal?.aborted) {
			cancelled = true;
			break;
		}
		const q = params.questions[i];
		if (!q) break;
		const header = q.header;

		if (q.multiSelect) {
			const selected = new Set<string>();
			const label = (o: (typeof q.options)[number]) =>
				`${selected.has(o.label) ? "✓ " : ""}${o.label} — ${o.description}`;
			for (;;) {
				const items = q.options.map(label);
				items.push(SENTINEL_NEXT);
				const chosen = await ui.select(`${header}: ${q.question}`, items, { signal });
				if (signal?.aborted || chosen == null) {
					cancelled = true;
					break;
				}
				if (chosen === SENTINEL_NEXT) break;
				const opt = q.options.find((o) => label(o) === chosen);
				if (!opt) {
					cancelled = true;
					break;
				}
				if (selected.has(opt.label)) selected.delete(opt.label);
				else selected.add(opt.label);
			}
			if (cancelled) break;
			if (selected.size > 0) {
				answers.push({
					questionIndex: i,
					question: q.question,
					kind: "multi",
					answer: null,
					selected: [...selected],
				});
			} else {
				cancelled = true;
				break;
			}
		} else {
			const items = q.options.map((o) => `${o.label} — ${o.description}`);
			items.push(SENTINEL_FREEFORM);
			const chosen = await ui.select(`${header}: ${q.question}`, items, { signal });
			if (signal?.aborted || chosen == null) {
				cancelled = true;
				break;
			}
			if (chosen === SENTINEL_FREEFORM) {
				const text = await ui.input(q.question, "Type your answer...", { signal });
				if (signal?.aborted || text == null) {
					cancelled = true;
					if (!signal?.aborted) answerInChat = q.question;
					break;
				}
				answers.push({
					questionIndex: i,
					question: q.question,
					kind: "custom",
					answer: String(text),
				});
			} else {
				const opt = q.options.find(
					(o) => chosen === o.label || `${o.label} — ${o.description}` === chosen,
				);
				answers.push({
					questionIndex: i,
					question: q.question,
					kind: "option",
					answer: opt?.label ?? String(chosen),
				});
			}
		}
	}

	return { answers, cancelled, ...(answerInChat ? { answerInChat } : {}) };
}
