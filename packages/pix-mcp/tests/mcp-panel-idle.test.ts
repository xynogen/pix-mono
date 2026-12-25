import { describe, expect, it, jest, mock } from "bun:test";
import { McpAddPanel } from "../src/mcp-add-panel.ts";
import { createMcpPanel } from "../src/mcp-panel.ts";
import { McpSetupPanel } from "../src/mcp-setup-panel.ts";

describe("MCP panels when idle", () => {
	it("never close by themselves, so unsaved work is kept", () => {
		jest.useFakeTimers();
		try {
			const done = mock(() => {});
			const tui = { requestRender() {} };
			const panels = [
				createMcpPanel({ mcpServers: {} }, null, new Map(), {} as never, tui, done),
				new McpAddPanel({ cwd: "/tmp", callbacks: {} as never }, tui, done),
				new McpSetupPanel(
					{ imports: [] } as never,
					{} as never,
					{ mode: "empty" } as never,
					tui,
					done,
				),
			];
			// A key press is the other place an idle timer would be armed.
			panels[1]?.handleInput("\r");
			jest.advanceTimersByTime(10 * 60_000);
			expect(done).not.toHaveBeenCalled();
		} finally {
			jest.useRealTimers();
		}
	});
});
