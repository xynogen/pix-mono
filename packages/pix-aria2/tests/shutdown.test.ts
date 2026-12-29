import { expect, mock, test } from "bun:test";

test("shutdown kills a daemon that is still starting", async () => {
	let kills = 0;
	const started = Promise.withResolvers<object>();
	try {
		mock.module("../src/daemon.ts", () => ({
			Aria2MissingError: class Aria2MissingError extends Error {},
			startDaemon: () => started.promise,
		}));
		mock.module("maria2/dist/index.js", () => ({ aria2: { tellActive: async () => [] } }));
		const { default: registerDownload } = await import("../src/index.ts");
		let shutdown: (() => Promise<void>) | undefined;
		let tool: { execute: (...args: unknown[]) => Promise<unknown> } | undefined;
		registerDownload({
			on(name: string, handler: () => Promise<void>) {
				if (name === "session_shutdown") shutdown = handler;
			},
			registerTool(value: { execute: (...args: unknown[]) => Promise<unknown> }) {
				tool = value;
			},
		} as never);
		if (!tool || !shutdown) throw new Error("download tool was not registered");

		const run = tool.execute("call", { action: "list" }, undefined, undefined, {
			cwd: ".",
			ui: { setWidget() {} },
		});
		const closing = shutdown();
		started.resolve({
			conn: {},
			proc: { once() {} },
			shutdown: async () => {
				kills++;
			},
		});
		await Promise.all([run, closing]);
		expect(kills).toBe(1);
	} finally {
		mock.restore();
	}
});
