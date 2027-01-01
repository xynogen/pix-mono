import { expect, test } from "bun:test";
import { noticeIcon, notifyRpc } from "../src/host-ui.ts";

test("notifyRpc keeps the given severity and stays silent in the terminal", () => {
	const seen: string[] = [];
	const ui = { notify: (text: string, type?: string) => seen.push(`${type}:${text}`) };
	notifyRpc({ mode: "tui", ui }, "no");
	notifyRpc({ mode: "rpc", ui }, "saved");
	notifyRpc({ mode: "rpc", ui }, "boom", "error");
	expect(seen).toEqual(["info:saved", "error:boom"]);
});

test("noticeIcon leaves the icon to the RPC client", () => {
	expect(noticeIcon({ mode: "tui" }, "!")).toBe("! ");
	expect(noticeIcon({ mode: "rpc" }, "!")).toBe("");
});
