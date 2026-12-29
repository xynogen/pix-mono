import { expect, test } from "bun:test";
import { isGranted, queueGatePrompt } from "../src/gate-grant.ts";

test("matches exact entries and ` *` prefixes, with an output-only suffix", () => {
	expect(isGranted("bun test", ["bun test"])).toBe(true);
	expect(isGranted("bun test pkg 2>&1 | tail -20", ["bun test *"])).toBe(true);
	expect(isGranted("rm -rf /tmp/a /home", ["rm -rf /tmp/a"])).toBe(false);
});

test("never covers a chain, redirect, substitution or other pipe", () => {
	for (const command of ["a x; rm y", "a x && b", "a x > f", "a $(b)", "a x | sh", "a x\nb"])
		expect(isGranted(command, ["a *"])).toBe(false);
});

test("runs dialogs one at a time, also after a failure", async () => {
	const order: number[] = [];
	const first = queueGatePrompt(async () => {
		await Bun.sleep(5);
		order.push(1);
		throw new Error("closed");
	});
	const second = queueGatePrompt(async () => order.push(2));
	await expect(first).rejects.toThrow("closed");
	await second;
	expect(order).toEqual([1, 2]);
});
