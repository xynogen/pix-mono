import { afterEach, expect, spyOn, test } from "bun:test";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import register from "../src/index.ts";
import { ProcManager } from "../src/manager.ts";

type Handler = (event: unknown, ctx: unknown) => Promise<void>;
const restores: { mockRestore(): void }[] = [];
afterEach(() => {
	for (const restore of restores.splice(0)) restore.mockRestore();
});

function setup() {
	const events = new Map<string, Handler>();
	let command: Handler | undefined;
	const pi: Partial<ExtensionAPI> = {
		registerTool() {},
		registerCommand(_name, spec) {
			// SAFETY: the test calls the handler with only the context fields it reads.
			command = spec.handler as unknown as Handler;
		},
	};
	Object.assign(pi, { on: (name: string, handler: Handler) => events.set(name, handler) });
	// SAFETY: pix-proc registers only events, one tool and one command.
	register(pi as ExtensionAPI);
	return { events, command: command! };
}

test("RPC session start does not wait for the orphan dialog", async () => {
	const killed: string[] = [];
	restores.push(
		spyOn(ProcManager.prototype, "findOrphans").mockResolvedValue([
			{ handle: "proc-dev", pgid: 42, command: "serve" },
		]),
		spyOn(ProcManager.prototype, "killOrphan").mockImplementation((o) => {
			killed.push(o.handle);
		}),
		spyOn(ProcManager.prototype, "shutdown").mockResolvedValue(undefined),
	);
	const asked = Promise.withResolvers<void>();
	const answer = Promise.withResolvers<string>();
	const notified = Promise.withResolvers<string>();
	const ui = {
		custom: async () => undefined,
		select: () => {
			asked.resolve();
			return answer.promise;
		},
		setWidget() {},
		notify: (message: string) => notified.resolve(message),
	};
	const { events } = setup();
	// Resolves while the dialog is still unanswered; an awaited dialog would hang here.
	await events.get("session_start")!({}, { mode: "rpc", ui });
	await asked.promise;
	expect(killed).toEqual([]);
	answer.resolve("Kill all");
	expect(await notified.promise).toContain("Killed 1");
	expect(killed).toEqual(["proc-dev"]);
	await events.get("session_shutdown")!({}, { ui });
});

test("/proc lists processes as text in RPC mode", async () => {
	restores.push(spyOn(ProcManager.prototype, "list").mockReturnValue([]));
	const notes: string[] = [];
	const ui = { custom: async () => undefined, notify: (message: string) => notes.push(message) };
	await setup().command("", { mode: "rpc", ui });
	expect(notes).toEqual(["no processes"]);
});
