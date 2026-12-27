/**
 * pix-search — adds input handling that opens a file-picker
 * overlay when you type `@` at a token boundary. The picker owns its own query
 * input, so spaces in the query work natively (no `@"…"` quoting). It lists
 * both files and their containing folders (so you can @-mention a directory),
 * ranked by fuzzy score + git recency, with a live preview of the selection.
 */

import { installEditorTrigger } from "@xynogen/pix-pretty/editor-trigger";
import { warnBinaryMissing } from "@xynogen/pix-pretty/tool-status";
import { topLevelDirs } from "@xynogen/pix-runtime/fs";
import type { ExtensionAPI } from "@xynogen/pix-runtime/host";
import { once } from "@xynogen/pix-runtime/once";
import { isHomeOrFsRoot } from "@xynogen/pix-runtime/paths";
import { hasTerminal } from "@xynogen/pix-runtime/platform";
import { pathToken } from "./editor.ts";
import { FilePicker } from "./picker.ts";
import { withDirectories } from "./rank.ts";
import { loadRecency, type RecencyMap } from "./recency.ts";
import { rgFiles } from "./rg.ts";

export default function pixSearch(pi: ExtensionAPI): void {
	once(pi, "pix-search", () => register(pi));
}

function register(pi: ExtensionAPI): void {
	pi.on("session_start", async (_event, ctx) => {
		if (!hasTerminal(ctx)) return;
		const cwd = ctx.cwd;

		// Warm the git-recency cache in the background; picker reads whatever is
		// ready when it opens (empty until the first git log returns).
		let recency: RecencyMap = new Map();
		void loadRecency(cwd).then(
			(map) => {
				recency = map;
			},
			(err: unknown) => warnBinaryMissing(ctx.ui, err),
		);

		// Open the picker overlay and resolve with the chosen path (or null).
		const openPicker = () =>
			ctx.ui.custom<string | null>(
				(tui, theme, _kb, done) => {
					// List files fresh each open so new/removed files are reflected.
					const controller = new AbortController();
					const picker = new FilePicker({
						files: [],
						recency,
						theme,
						cwd,
						done,
						onChange: () => tui.requestRender(),
					});
					// Home or `/`: top-level folders only; `rg --files` there lists every file on disk.
					if (isHomeOrFsRoot(cwd)) picker.setFiles(topLevelDirs(cwd));
					else
						void rgFiles(cwd, controller.signal).then((files) =>
							picker.setFiles(withDirectories(files)),
						);
					return {
						render: (width: number) => picker.render(width),
						handleInput: (data: string) => picker.handleInput(data),
						invalidate: () => picker.invalidate(),
						dispose: () => controller.abort(),
					};
				},
				{ overlay: true, overlayOptions: { anchor: "center", width: "60%", maxHeight: "60%" } },
			);

		installEditorTrigger(ctx.ui, "pix-search", {
			key: "@",
			label: "File",
			open: async () => {
				const path = await openPicker();
				return path ? pathToken(path) : null;
			},
		});
	});
}
