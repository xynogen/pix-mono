import { expect, spyOn, test } from "bun:test";
import { createPoller, lingerWindows } from "../src/live-widget.ts";

test("poller keeps one interval and restarts after stop", () => {
	const set = spyOn(globalThis, "setInterval");
	const poller = createPoller(() => {}, 60_000);
	try {
		poller.start();
		poller.start();
		expect(set).toHaveBeenCalledTimes(1);
		poller.stop();
		poller.start();
		expect(set).toHaveBeenCalledTimes(2);
	} finally {
		poller.stop();
		set.mockRestore();
	}
});

test("linger windows scale, and a non-positive base falls back", () => {
	expect(lingerWindows(4_000, 1, 3)).toEqual({ ok: 4_000, error: 12_000 });
	expect(lingerWindows(0, 3, 9)).toEqual({ ok: 30_000, error: 90_000 });
});
