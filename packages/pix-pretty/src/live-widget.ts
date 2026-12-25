/** Polling and linger shared by the live above-editor widgets. */

/** One restartable interval: `start` is a no-op while it already runs. */
export function createPoller(tick: () => void, ms: number): { start(): void; stop(): void } {
	let timer: ReturnType<typeof setInterval> | undefined;
	return {
		start() {
			timer ??= setInterval(tick, ms);
		},
		stop() {
			if (timer === undefined) return;
			clearInterval(timer);
			timer = undefined;
		},
	};
}

/** Fallback base when the configured delay is not positive (never linger 0 ms). */
export const DEFAULT_LINGER_BASE_MS = 10_000;

/** Scale the ok/error linger windows of finished rows from one base delay. */
export function lingerWindows(
	baseMs: number,
	okScale: number,
	errorScale: number,
): { ok: number; error: number } {
	const base = baseMs > 0 ? baseMs : DEFAULT_LINGER_BASE_MS;
	return { ok: base * okScale, error: base * errorScale };
}
