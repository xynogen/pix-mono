import type { ExtensionUIContext } from "@xynogen/pix-runtime/host";
import type { Params } from "./schema.ts";
import { SENTINEL_FREEFORM } from "./schema.ts";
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

	return { answers, cancelled, ...(answerInChat ? { answerInChat } : {}) };
}
