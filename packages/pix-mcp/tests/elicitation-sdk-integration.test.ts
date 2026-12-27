import { afterEach, beforeEach, describe, expect, it, mock } from "bun:test";
import { fileURLToPath } from "node:url";
import type { ExtensionContext, ExtensionUIContext } from "@earendil-works/pi-coding-agent";
import { hasTerminal } from "@xynogen/pix-runtime/platform";
import { createDirectToolExecutor } from "../src/direct-tools.ts";
import { executeCall } from "../src/proxy-modes.ts";
import { McpServerManager } from "../src/server-manager.ts";
import type { McpExtensionState } from "../src/state.ts";
import type { DirectToolSpec, ToolMetadata } from "../src/types.ts";
import { UiResourceHandler } from "../src/ui-resource-handler.ts";

const mocks = { open: mock(async () => undefined) };
mock.module("open", () => ({ default: mocks.open }));

const fixture = fileURLToPath(new URL("./fixtures/elicitation-server.ts", import.meta.url));
const definition = { command: process.execPath, args: [fixture] };
const managers: McpServerManager[] = [];

function createUi(answers: string[] = []): ExtensionUIContext {
	return {
		select: mock(async () => answers.shift()),
		input: mock(async () => "stock-pi-user"),
		notify: mock(() => {}),
	} as unknown as ExtensionUIContext;
}

async function createConnectedManager(mode: ExtensionContext["mode"], answers: string[] = []) {
	const ui = createUi(answers);
	const manager = new McpServerManager();
	manager.setElicitationConfig({
		ui,
		allowUrl: hasTerminal({ mode }),
	});
	await manager.connect("real", definition);
	managers.push(manager);
	return { manager, ui };
}

function createState(manager: McpServerManager, metadata: ToolMetadata[]): McpExtensionState {
	// Partial fixture — only the fields the elicitation path reads.
	return {
		manager,
		config: { settings: {}, mcpServers: { real: definition } },
		toolMetadata: new Map([["real", metadata]]),
		failureTracker: new Map(),
		uiResourceHandler: new UiResourceHandler(manager),
		completedUiSessions: [],
		uiServer: null,
	} as unknown as McpExtensionState;
}

function resultText(result: { content?: Array<{ type: string; text?: string }> }): string {
	return result.content?.find((item) => item.type === "text")?.text ?? "";
}

describe("elicitation with the real MCP SDK", () => {
	beforeEach(() => mocks.open.mockClear());

	afterEach(async () => {
		await Promise.all(managers.splice(0).map((manager) => manager.closeAll()));
	});

	it.each([
		["tui", { form: {}, url: {} }],
		["rpc", { form: {} }],
	] as const)("advertises stock Pi %s capabilities and completes form elicitation", async (mode, capabilities) => {
		const { manager } = await createConnectedManager(mode, ["Continue", "Enter value", "Submit"]);
		const connection = manager.getConnection("real")!;

		const capabilityResult = await connection.client.callTool({
			name: "capabilities",
			arguments: {},
		});
		expect(JSON.parse(resultText(capabilityResult))).toEqual(capabilities);

		const formResult = await connection.client.callTool({ name: "form", arguments: {} });
		expect(JSON.parse(resultText(formResult))).toEqual({
			action: "accept",
			content: { name: "stock-pi-user" },
		});
	});

	it("rejects URL elicitation over real SDK dispatch in stock Pi RPC mode", async () => {
		const { manager } = await createConnectedManager("rpc");
		const connection = manager.getConnection("real")!;

		// ponytail: `await expect(p).rejects.toThrow()` hangs in Bun 1.4 for this SDK error.
		// Catch the rejection and assert on it directly.
		const error = await connection.client.callTool({ name: "url", arguments: {} }).then(
			() => undefined,
			(e: unknown) => e,
		);
		expect((error as Error | undefined)?.message).toMatch(
			/does not support URL-mode elicitation requests/,
		);
		expect(mocks.open).not.toHaveBeenCalled();
	});

	it("dispatches URL elicitation and its completion notification over the real SDK", async () => {
		const { manager, ui } = await createConnectedManager("tui", ["Open"]);
		const connection = manager.getConnection("real")!;

		const result = await connection.client.callTool({ name: "url", arguments: {} });

		expect(JSON.parse(resultText(result))).toEqual({ action: "accept" });
		expect(mocks.open).toHaveBeenCalledWith("https://example.com/authorize");
		expect(ui.notify).toHaveBeenCalledWith(
			"MCP browser interaction for real completed. You can retry the tool now.",
			"info",
		);
		expect(ui.notify).toHaveBeenCalledTimes(2);
	});

	it.each([
		["proxy tool", { originalName: "url-required" }, "proxy"],
		["direct tool", { originalName: "url-required" }, "direct"],
		["proxy resource", { originalName: "resource", resourceUri: "test://url-required" }, "proxy"],
		["direct resource", { originalName: "resource", resourceUri: "test://url-required" }, "direct"],
		["proxy UI resource", { originalName: "app", uiResourceUri: "ui://url-required" }, "proxy"],
		["direct UI resource", { originalName: "app", uiResourceUri: "ui://url-required" }, "direct"],
	] as const)("handles real -32042 errors from a %s", async (_label, spec, adapter) => {
		const { manager } = await createConnectedManager("tui", ["Open"]);
		const metadata: ToolMetadata = {
			name: `real_${spec.originalName}`,
			description: "integration test",
			...spec,
		};
		const state = createState(manager, [metadata]);

		const result =
			adapter === "proxy"
				? await executeCall(state, metadata.name, {}, "real")
				: await createDirectToolExecutor(
						() => state,
						() => null,
						{
							serverName: "real",
							prefixedName: metadata.name,
							description: metadata.description,
							...spec,
						} as DirectToolSpec,
					)("id", {}, undefined, undefined, {} as never);

		expect(result.details).toMatchObject({ error: "url_elicitation_required", action: "accept" });
		expect(result.content[0]).toMatchObject({
			type: "text",
			text: expect.stringContaining("retry the tool"),
		});
		expect(mocks.open).toHaveBeenCalledWith("https://example.com/connect");
	});
});
