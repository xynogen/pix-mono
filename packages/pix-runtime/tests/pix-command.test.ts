import { expect, test } from "bun:test";
import { forward } from "../src/pix-command.ts";

test("forward ignores prototype keys in overrides", () => {
	const target = { value: 1, toString: () => "target" };
	const proxy = forward(target, { value: () => 2 });
	expect(proxy.value).toBe(2);
	expect(proxy.toString()).toBe("target");
});
