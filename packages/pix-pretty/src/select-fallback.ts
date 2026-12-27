/**
 * pix-pretty/select-fallback — permission dialog for hosts without custom overlays.
 *
 * In RPC mode (ACP clients) `ui.custom()` resolves undefined without building the
 * component. The same decision is then asked through the host's `select()` dialog.
 */

import type { OverlayChoice, OverlayConfig, OverlayResult } from "./gate-overlay.ts";
import { stripEscapes } from "./sanitize.ts";

export interface SelectUI {
	select?(
		title: string,
		options: string[],
		opts?: { signal?: AbortSignal; timeout?: number },
	): Promise<string | undefined>;
}

export async function selectOverlay(
	ui: SelectUI,
	config: OverlayConfig,
	choices: readonly OverlayChoice[],
	approveVals: readonly string[],
): Promise<OverlayResult> {
	if (!ui.select || config.signal?.aborted) return { action: "denied" };
	// Never fall back to input(): it is unmasked and the client can log the password.
	if (config.mode === "sudo") {
		throw new Error(
			"Password entry needs Pi in a terminal: this client has no masked input. Nothing was run.",
		);
	}

	const title = stripEscapes([config.title, ...(config.body ?? [])].join("\n"));
	const timeout = config.timeoutMs || undefined;
	const startedAt = performance.now();
	const label = await ui.select(
		title,
		choices.map((c) => c.label),
		{ signal: config.signal, timeout },
	);
	if (config.signal?.aborted) return { action: "denied" };

	const choice = choices.find((c) => c.label === label)?.value;
	if (choice === undefined) {
		// The host reports a timeout and a dismissal the same way.
		const timedOut = timeout !== undefined && performance.now() - startedAt >= timeout;
		return { action: timedOut ? "timeout" : "denied" };
	}
	return { action: approveVals.includes(choice) ? "approved" : "denied", choice };
}
