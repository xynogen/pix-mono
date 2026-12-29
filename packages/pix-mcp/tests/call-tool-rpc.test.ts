import { expect, test } from "bun:test";
import { callMcpTool } from "../src/call-tool.ts";
import { updateStatusBar } from "../src/server-status.ts";
import type { McpExtensionState } from "../src/state.ts";

test("an RPC client gets no UI session, no browser, and is told so", async () => {
	const opened: string[] = [];
	// SAFETY: the fake carries only the members `callMcpTool` reads on this path.
	const state = {
		mode: "rpc",
		config: { mcpServers: {} },
		uiServer: null,
		openBrowser: async (url: string) => void opened.push(url),
		uiResourceHandler: {
			readUiResource: async () => {
				throw new Error("must not read the UI resource");
			},
		},
		manager: { touch() {}, incrementInFlight() {}, decrementInFlight() {} },
	} as unknown as McpExtensionState;
	const connection = {
		client: { callTool: async () => ({ content: [{ type: "text", text: "done" }] }) },
	} as unknown as Parameters<typeof callMcpTool>[2];

	const outcome = await callMcpTool(
		state,
		"srv",
		connection,
		{ originalName: "app", uiResourceUri: "ui://x" },
		{},
		undefined,
		{ assumeUiOpen: true },
	);

	expect(outcome.uiOpen).toBe(false);
	expect(JSON.stringify(outcome.content)).toContain("No interactive UI is available");
	expect(opened).toEqual([]);
});

test("the RPC status text carries no theme color", () => {
	const seen: (string | undefined)[] = [];
	// SAFETY: the fake carries only the members `updateStatusBar` reads.
	const state = {
		mode: "rpc",
		config: { mcpServers: { a: {} } },
		manager: { getAllConnections: () => new Map() },
		ui: {
			setStatus: (_key: string, text?: string) => seen.push(text),
			theme: { fg: (_color: string, text: string) => `<c>${text}` },
		},
	} as unknown as McpExtensionState;
	updateStatusBar(state);
	expect(seen).toEqual(["MCP: 0/1 servers"]);
});
