/**
 * pix-core plan mode — `/plan` opens a modal to manage saved plans in
 * `<cwd>/.pi/plans/*.md`. Plan mode turns on when the user starts a new plan or
 * edits one from the modal. Shift+Tab, or ctrl+alt+p, toggles it by hand.
 * Tab in an empty prompt cycles the thinking level (Pi's default Shift+Tab action).
 *
 * While plan mode is on:
 *   - available tools stay unchanged;
 *   - `edit` and `write` may only target this project's `.pi/plans/`;
 *   - no hidden prompt: "+ New plan" pastes PLAN_GUIDE into the prompt bar as a chip (sent as <paste>).
 *
 * Plan file format: YAML-ish frontmatter (`title`, `description`) + markdown
 * body (the plan itself). Executing a plan sends a normal, visible user
 * message — no hidden automation.
 */

import { isAbsolute, join, relative, resolve } from "node:path";
import { chipTag } from "@xynogen/pix-pretty/chips";
import { dialogUI, paint } from "@xynogen/pix-pretty/host-ui";
import { icon } from "@xynogen/pix-pretty/icon-catalog";
import { modalOverlayOptions } from "@xynogen/pix-pretty/modal-frame";
import { CustomEditor, Key, matchesKey } from "@xynogen/pix-pretty/tui";
import { mkdirSync, readdirSync, readFileSync, rmSync, statSync } from "@xynogen/pix-runtime/fs";
import {
	type ExtensionAPI,
	type ExtensionContext,
	isToolCallEventType,
} from "@xynogen/pix-runtime/host";
import { projectRel } from "@xynogen/pix-runtime/paths";
import { hasTerminal, isRpcClient, isRpcHost } from "@xynogen/pix-runtime/platform";
import { validateOutputPath } from "@xynogen/pix-runtime/safe-path";
import { PlanModal, type PlanModalResult } from "./plan-modal.ts";

// ponytail: only edit/write paths are guarded here. Other tools are not sandboxed.
// PLAN_GUIDE asks for read-only use. Use pix-gate for command restrictions.
const PLAN_DIR = projectRel("plans");
const STATE_ENTRY = "pix-plan-mode";

// Visible guide: /plan → "+ New plan" pastes this into the prompt bar as a chip for the user
// to read, edit, and send. Nothing is injected into the system prompt.
const PLAN_GUIDE = `[PLAN MODE] Write an implementation plan. Do not change project code.
Use any available tool to explore without changing project files. Never use tools to edit project code, install, commit, or delete.
Save ONE plan with \`write\` to \`${PLAN_DIR}/YYYY-MM-DD-<feature-name>.md\`. Use \`edit\` or \`write\` to revise it. Both tools are restricted to this project's \`${PLAN_DIR}/\`.

Format:
---
title: <Feature name>
description: <One sentence: what this builds and why>
---
# <Feature Name> Implementation Plan
**Goal:** <one sentence>
**Architecture:** <2-3 sentences>
**Tech Stack:** <key technologies>
---
### Task N: <Component Name>
**Files:** Create/Modify/Test with exact paths
**Step 1: Write the failing test** — exact test code
**Step 2: Run test to verify it fails** — exact command + expected FAIL output
**Step 3: Write minimal implementation** — exact code
**Step 4: Run test to verify it passes** — exact command + expected PASS
**Step 5: Commit** — \`git commit -m "feat: ..."\`

Rules: exact file paths, complete code, exact commands with expected output, bite-sized steps (2-5 min each), TDD first, DRY, YAGNI. Never git-add the plan.
When done, say: "Plan saved to <path>. Use /plan to run it."
The goal follows this guide.`;

export interface Plan {
	updated_at?: number;
	file: string;
	title: string;
	description: string;
	body: string;
}

/** Parse `---\ntitle: …\ndescription: …\n---\nbody`. Missing frontmatter → file name as title. */
export function parsePlan(file: string, text: string): Plan {
	const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/.exec(text);
	const meta = m?.[1] ?? "";
	const field = (k: string) => new RegExp(`^${k}:\\s*(.*)$`, "m").exec(meta)?.[1]?.trim() ?? "";
	return {
		file,
		title: field("title") || file.replace(/\.md$/, ""),
		description: field("description"),
		body: m ? (m[2] ?? "") : text,
	};
}

/** True when `path` (relative to cwd or absolute) resolves inside `<cwd>/.pi/plans/`. */
export function isPlanPath(cwd: string, path: string): boolean {
	const rel = relative(resolve(cwd, PLAN_DIR), resolve(cwd, path));
	return rel !== "" && !rel.startsWith("..") && !isAbsolute(rel);
}

export function listPlans(cwd: string): Plan[] {
	const dir = resolve(cwd, PLAN_DIR);
	let files: string[];
	try {
		files = readdirSync(dir).filter((f) => f.endsWith(".md"));
	} catch {
		return [];
	}
	return files
		.map((f) => ({
			...parsePlan(f, readFileSync(join(dir, f), "utf-8")),
			updated_at: statSync(join(dir, f)).mtimeMs,
		}))
		.sort((a, b) => b.updated_at - a.updated_at || b.file.localeCompare(a.file));
}

/** Restrict keyboard thinking changes to an empty prompt, even with custom Pi bindings. */
export function attachModeKeys(
	editor: Pick<CustomEditor, "getText" | "handleInput"> &
		Partial<Pick<CustomEditor, "actionHandlers" | "isShowingAutocomplete">>,
	toggleMode: () => void,
): void {
	// Pi can load the editor from a different module instance than the extension.
	const { actionHandlers } = editor;
	if (!(actionHandlers instanceof Map)) return;
	const handleInput = editor.handleInput.bind(editor);
	editor.handleInput = (data: string) => {
		if (matchesKey(data, "shift+tab")) {
			toggleMode();
			return;
		}
		const action = "app.thinking.cycle";
		const canCycle = editor.getText() === "" && !editor.isShowingAutocomplete?.();
		const cycle = actionHandlers.get(action);
		if (canCycle && cycle && matchesKey(data, "tab")) {
			cycle();
			return;
		}
		if (canCycle || !cycle) return handleInput(data);

		// Let the editor handle Tab normally, even if Pi also binds it to thinking.
		actionHandlers.delete(action);
		try {
			handleInput(data);
		} finally {
			actionHandlers.set(action, cycle);
		}
	};
}

/** Footer status: plan mode shows its icon and label, normal mode shows only its icon. */
export function modeStatus(
	on: boolean,
	fg: (role: "warning" | "muted", text: string) => string,
): string {
	return on ? fg("warning", icon("mode.plan")) : fg("muted", icon("mode.normal"));
}

/** The plan modal as plain dialogs, for an RPC client that cannot show a custom component. */
async function pickRpc(ctx: ExtensionContext, on: boolean): Promise<PlanModalResult | undefined> {
	const ui = dialogUI(ctx);
	const toggle = on ? "Turn plan mode off" : "Turn plan mode on";
	const plans = new Map(listPlans(ctx.cwd).map((plan) => [`${plan.title} (${plan.file})`, plan]));
	const picked = await ui.select("Plans", ["+ New plan", toggle, ...plans.keys()]);
	if (picked === "+ New plan") return { kind: "new" };
	if (picked === toggle) return { kind: "toggle" };
	const plan = plans.get(picked ?? "");
	if (!plan) return;
	const action = await ui.select(plan.title, ["Execute", "Edit", "Delete"]);
	if (action === "Execute") return { kind: "execute", plan };
	if (action === "Edit") return { kind: "edit", plan };
	if (action === "Delete" && (await ui.confirm("Delete plan?", plan.file))) {
		return { kind: "delete", plan };
	}
}

/** RPC gets `/plan` as plain dialogs. The shortcut and editor keys need Pi's terminal UI. */
export default function registerPlanMode(pi: ExtensionAPI, rpc = isRpcHost()): void {
	let enabled = false;

	function apply(ctx: ExtensionContext, on: boolean): void {
		if (on && !enabled) {
			mkdirSync(resolve(ctx.cwd, PLAN_DIR), { recursive: true });
		}
		const changed = enabled !== on;
		enabled = on;
		ctx.ui.setStatus(
			"plan",
			modeStatus(on, (r, t) => paint(ctx, r, t)),
		);
		pi.appendEntry(STATE_ENTRY, { enabled });
		if (changed) {
			ctx.ui.notify(
				on
					? `Plan mode on: all tools available. Edit/write only inside this project's ${PLAN_DIR}/.`
					: "Plan mode off: edit/write restrictions removed.",
			);
		}
	}

	function execute(ctx: ExtensionContext, path: string): void {
		apply(ctx, false);
		pi.sendUserMessage(`Execute the plan in \`${path}\`. Follow its tasks in order.`);
	}

	/** Ask for the text that a terminal user types after the chip, then send it visibly. */
	async function sendRpcPrompt(ctx: ExtensionContext, title: string, guide: string) {
		const text = (await dialogUI(ctx).input(title))?.trim();
		if (!text) return;
		apply(ctx, true);
		pi.sendUserMessage(`${guide}\n\n${text}`);
	}

	async function openModal(ctx: ExtensionContext): Promise<void> {
		let requestRender = () => {};
		const result = rpc
			? await pickRpc(ctx, enabled)
			: await ctx.ui.custom<PlanModalResult | undefined>(
					(tui, theme, kb, done) => {
						requestRender = () => tui.requestRender();
						return new PlanModal(listPlans(ctx.cwd), PLAN_DIR, enabled, tui, theme, kb, done);
					},
					{ overlay: true, overlayOptions: modalOverlayOptions() },
				);
		if (!result) return;
		if (result.kind === "toggle") {
			apply(ctx, !enabled);
			return rpc ? undefined : openModal(ctx);
		}
		if (result.kind === "new") {
			if (rpc) return sendRpcPrompt(ctx, "Goal of the new plan", PLAN_GUIDE);
			apply(ctx, true);
			// pix-display turns <prompt name="plan"> into a "prompt" chip and sends
			// the tag verbatim, so the model sees the guide and the user sees a chip.
			// pix-display adds the trailing space after the chip.
			ctx.ui.setEditorText("");
			ctx.ui.pasteToEditor(chipTag.prompt("plan", PLAN_GUIDE));
			// pasteToEditor does not repaint; without this the chip waits for the next
			// unrelated render (footer tick, keypress), which felt like a 2 s lag.
			requestRender();
			return;
		}
		const path = join(PLAN_DIR, result.plan.file);
		if (result.kind === "edit") {
			const edit = `Edit the plan in \`${path}\` with \`write\`. Keep its title/description header.`;
			if (rpc) return sendRpcPrompt(ctx, "Change to the plan", `${edit} Apply this change:`);
			// The model edits the file. The chip holds the instruction + path; the user
			// types only the change after it.
			apply(ctx, true);
			ctx.ui.setEditorText("");
			ctx.ui.pasteToEditor(
				chipTag.prompt("plan-edit", `${edit} Apply the change the user gives after this tag.`),
			);
			requestRender();
			return;
		}
		if (result.kind === "delete") {
			rmSync(resolve(ctx.cwd, path));
			ctx.ui.notify(`Deleted ${path}`, "info");
			return openModal(ctx);
		}
		execute(ctx, path);
	}

	pi.registerCommand("plan", {
		description: `Manage saved plans (${PLAN_DIR}): new, execute, edit, delete, toggle plan mode`,
		handler: (_args, ctx) => openModal(ctx),
	});

	function registerKeys(): void {
		pi.registerShortcut(Key.ctrlAlt("p"), {
			description: "Toggle plan mode",
			handler: (ctx) => apply(ctx, !enabled),
		});

		pi.on("session_start", (_event, ctx) => {
			if (!hasTerminal(ctx)) return;
			const previous = ctx.ui.getEditorComponent();
			ctx.ui.setEditorComponent((tui, theme, kb) => {
				const editor = previous?.(tui, theme, kb) ?? new CustomEditor(tui, theme, kb);
				attachModeKeys(editor, () => apply(ctx, !enabled));
				return editor;
			});
		});
	}

	if (!rpc) registerKeys();

	pi.on("tool_call", async (event, ctx) => {
		if (!enabled) return;
		if (!isToolCallEventType("edit", event) && !isToolCallEventType("write", event)) return;
		const path = event.input.path;
		if (typeof path !== "string" || !isPlanPath(ctx.cwd, path)) {
			return {
				block: true,
				reason: `Plan mode: ${event.toolName} only inside ${resolve(ctx.cwd, PLAN_DIR)}/. Got: ${path}`,
			};
		}
		const checked = await validateOutputPath(resolve(ctx.cwd, path));
		if (!checked.ok) return { block: true, reason: `Plan mode: ${checked.reason}` };
	});

	pi.on("session_start", async (_event, ctx) => {
		const entry = ctx.sessionManager
			.getEntries()
			.filter(
				(e: { type: string; customType?: string }) =>
					e.type === "custom" && e.customType === STATE_ENTRY,
			)
			.pop() as { data?: { enabled?: boolean } } | undefined;
		enabled = entry?.data?.enabled === true;
		ctx.ui.setStatus(
			"plan",
			modeStatus(enabled, (r, t) => paint(ctx, r, t)),
		);
		if (enabled && isRpcClient(ctx)) {
			ctx.ui.notify(
				`Plan mode is on: edit/write only inside this project's ${PLAN_DIR}/. Use /plan to turn it off.`,
				"warning",
			);
		}
	});
}
