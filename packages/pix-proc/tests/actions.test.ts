import { afterEach, expect, test } from "bun:test";
import { runAction } from "../src/actions.ts";
import { ProcManager } from "../src/manager.ts";

let mgr: ProcManager;
afterEach(async () => {
	for (const m of mgr.list()) await mgr.stop(m.handle, 100);
});

test("restart replaces a process with a new handle, same command", async () => {
	mgr = new ProcManager();
	const old = mgr.start("sleep 30", process.cwd());
	const r = await runAction(
		mgr,
		{ action: "restart", handle: old.handle },
		process.cwd(),
		() => {},
	);
	expect(r.ok).toBe(true);
	expect(r.handle).not.toBe(old.handle);
	expect(mgr.list().map((m) => m.command)).toEqual(["sleep 30"]);
	expect((await runAction(mgr, { action: "restart", handle: "nope" }, "/", () => {})).ok).toBe(
		false,
	);
}, 10000);
