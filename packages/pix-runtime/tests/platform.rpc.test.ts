import { expect, test } from "bun:test";
import { hostSupports, isRpcHost } from "../src/platform.ts";

test("only --mode rpc counts as an RPC client", () => {
	expect(isRpcHost(["node", "pi", "--mode", "rpc"])).toBe(true);
	expect(isRpcHost(["node", "pi"])).toBe(false);
	expect(isRpcHost(["node", "pi", "--mode", "json"])).toBe(false);
	expect(isRpcHost(["node", "pi", "rpc"])).toBe(false);
});

test("a feature needs both its OS and, when asked, the terminal", () => {
	const rpc = ["pi", "--mode", "rpc"];
	expect(hostSupports({ os: ["linux"] }, "win32", [])).toBe(false);
	expect(hostSupports({ os: ["linux"] }, "linux", rpc)).toBe(true);
	expect(hostSupports({ terminal: true }, "linux", rpc)).toBe(false);
	expect(hostSupports({ terminal: true }, "linux", [])).toBe(true);
});
