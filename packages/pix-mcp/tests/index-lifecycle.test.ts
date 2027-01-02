import { afterEach, beforeEach, describe, expect, it, mock, spyOn } from "bun:test";
import { logger } from "../src/logger.ts";

const mocks = {
	initializeMcp: mock(),
	updateStatusBar: mock(),
	flushMetadataCache: mock(),
	shutdownOAuth: mock().mockResolvedValue(undefined),
	loadMcpConfig: mock((): any => ({ mcpServers: {} })),
	loadMetadataCache: mock((): any => null),
	patchOutBuiltinMcp: mock(() => false),
	buildProxyDescription: mock(() => "MCP gateway"),
	createDirectToolExecutor: mock(() => mock()),
	getMissingConfiguredDirectToolServers: mock((): string[] => []),
	resolveDirectTools: mock((): any[] => []),
	resolveCodemodeTools: mock((): any[] => []),
	openMcpPanel: mock(),
	openMcpSetup: mock(),
	executeAuthComplete: mock(),
	executeAuthStart: mock(),
	executeCall: mock(),
	executeConnect: mock(),
	executeDescribe: mock(),
	executeList: mock(),
	executeSearch: mock(),
	executeStatus: mock(),
	executeUiMessages: mock(),
	getConfigPathFromArgv: mock(() => undefined),
	normalizeDirectToolInputSchema: mock((schema: unknown) =>
		schema && typeof schema === "object" && !Array.isArray(schema)
			? Object.fromEntries(
					Object.entries(schema).filter(
						([key]) => key !== "$schema" && key !== "additionalProperties",
					),
				)
			: { type: "object", properties: {} },
	),
	truncateAtWord: mock((text: string) => text),
	takeUnsupportedConfigNotes: mock((): string[] => []),
	takeSkippedDirectTools: mock((): string[] => []),
	noteSkippedDirectTool: mock((_name: string) => {}),
};

mock.module("../src/init.ts", () => ({
	initializeMcp: mocks.initializeMcp,
}));
mock.module("../src/server-status.ts", () => ({
	updateStatusBar: mocks.updateStatusBar,
	flushMetadataCache: mocks.flushMetadataCache,
}));

mock.module("../src/mcp-auth-flow.ts", () => ({
	shutdownOAuth: mocks.shutdownOAuth,
}));

mock.module("../src/config.ts", () => ({
	loadMcpConfig: mocks.loadMcpConfig,
	takeUnsupportedConfigNotes: mocks.takeUnsupportedConfigNotes,
}));

mock.module("../src/metadata-cache.ts", () => ({
	loadMetadataCache: mocks.loadMetadataCache,
}));

mock.module("../src/patch-builtin.ts", () => ({
	patchOutBuiltinMcp: mocks.patchOutBuiltinMcp,
}));

mock.module("../src/direct-tools.ts", () => ({
	buildProxyDescription: mocks.buildProxyDescription,
	createDirectToolExecutor: mocks.createDirectToolExecutor,
	getMissingConfiguredDirectToolServers: mocks.getMissingConfiguredDirectToolServers,
	resolveDirectTools: mocks.resolveDirectTools,
	resolveCodemodeTools: mocks.resolveCodemodeTools,
	noteSkippedDirectTool: mocks.noteSkippedDirectTool,
	takeSkippedDirectTools: mocks.takeSkippedDirectTools,
}));

mock.module("../src/commands.ts", () => ({
	openMcpPanel: mocks.openMcpPanel,
	openMcpSetup: mocks.openMcpSetup,
}));

mock.module("../src/proxy-modes.ts", () => ({
	executeAuthComplete: mocks.executeAuthComplete,
	executeAuthStart: mocks.executeAuthStart,
	executeCall: mocks.executeCall,
	executeConnect: mocks.executeConnect,
	executeDescribe: mocks.executeDescribe,
	executeList: mocks.executeList,
	executeSearch: mocks.executeSearch,
	executeStatus: mocks.executeStatus,
	executeUiMessages: mocks.executeUiMessages,
}));

const actualUtils = await import("../src/utils.ts");
mock.module("../src/utils.ts", () => ({
	...actualUtils,
	getConfigPathFromArgv: mocks.getConfigPathFromArgv,
	normalizeDirectToolInputSchema: mocks.normalizeDirectToolInputSchema,
	truncateAtWord: mocks.truncateAtWord,
}));

function createDeferred<T>() {
	let resolve!: (value: T) => void;
	const promise = new Promise<T>((res) => {
		resolve = res;
	});
	return { promise, resolve };
}

function createState() {
	return {
		manager: { getAllConnections: () => new Map() },
		lifecycle: { gracefulShutdown: mock().mockResolvedValue(undefined) },
		toolMetadata: new Map(),
		config: { mcpServers: {} },
		failureTracker: new Map(),
		uiResourceHandler: {},
		consentManager: {},
		uiServer: null,
		completedUiSessions: [],
		openBrowser: mock(),
	} as any;
}

function createPi() {
	const handlers = new Map<string, (...args: any[]) => unknown>();
	const tools = new Map<string, any>();
	let activeTools: string[] = [];
	return {
		handlers,
		tools,
		api: {
			registerTool: mock((tool: any) => {
				tools.set(tool.name, tool);
				if (!activeTools.includes(tool.name)) activeTools.push(tool.name);
			}),
			registerFlag: mock(),
			registerCommand: mock(),
			on: mock((event: string, handler: (...args: any[]) => unknown) => {
				handlers.set(event, handler);
			}),
			getAllTools: mock(() => [...tools.values()]),
			getActiveTools: mock(() => [...activeTools]),
			setActiveTools: mock((names: string[]) => {
				activeTools = names.filter((name) => tools.has(name));
			}),
		} as any,
	};
}

describe("mcpAdapter session lifecycle", () => {
	const originalDirectTools = process.env.MCP_DIRECT_TOOLS;

	beforeEach(() => {
		logger.clearHandlers();
		logger.setConsoleOutput(true);
		delete process.env.MCP_DIRECT_TOOLS;
		for (const value of Object.values(mocks)) {
			if (typeof value === "function" && "mockReset" in value) {
				value.mockReset();
			}
		}

		mocks.initializeMcp.mockResolvedValue(createState());
		mocks.shutdownOAuth.mockResolvedValue(undefined);
		mocks.loadMcpConfig.mockReturnValue({ mcpServers: {} });
		mocks.loadMetadataCache.mockReturnValue(null);
		mocks.buildProxyDescription.mockReturnValue("MCP gateway");
		mocks.createDirectToolExecutor.mockReturnValue(mock());
		mocks.getMissingConfiguredDirectToolServers.mockReturnValue([]);
		mocks.resolveDirectTools.mockReturnValue([]);
		mocks.resolveCodemodeTools.mockReturnValue([]);
		mocks.getConfigPathFromArgv.mockReturnValue(undefined);
		mocks.normalizeDirectToolInputSchema.mockImplementation((schema: unknown) =>
			schema && typeof schema === "object" && !Array.isArray(schema)
				? Object.fromEntries(
						Object.entries(schema).filter(
							([key]) => key !== "$schema" && key !== "additionalProperties",
						),
					)
				: { type: "object", properties: {} },
		);
		mocks.truncateAtWord.mockImplementation((text: string) => text);
		mocks.takeUnsupportedConfigNotes.mockReturnValue([]);
		mocks.takeSkippedDirectTools.mockReturnValue([]);
	});

	afterEach(() => {
		logger.clearHandlers();
		logger.setConsoleOutput(true);
		if (originalDirectTools === undefined) {
			delete process.env.MCP_DIRECT_TOOLS;
		} else {
			if (originalDirectTools === undefined) delete process.env.MCP_DIRECT_TOOLS;
			else process.env.MCP_DIRECT_TOOLS = originalDirectTools;
		}
	});

	it("registers newly discovered direct tools after init and refreshes their definitions", async () => {
		const state = createState();
		state.config = {
			mcpServers: { demo: { directTools: true } },
			settings: { toolPrefix: "none" },
		};
		const cache = { version: 1, servers: { demo: { tools: [] } } };
		const spec = {
			serverName: "demo",
			originalName: "search",
			prefixedName: "search",
			description: "Search demo",
			inputSchema: { type: "object", properties: { query: { type: "string" } } },
		};
		mocks.initializeMcp.mockImplementation(async () => {
			mocks.loadMetadataCache.mockReturnValue(cache);
			mocks.resolveDirectTools.mockReturnValue([spec]);
			return state;
		});
		const { default: mcpAdapter } = await import("../src/index.ts");
		const { api, handlers, tools } = createPi();
		mcpAdapter(api);
		await handlers.get("session_start")?.({}, {});
		await Promise.resolve();

		expect(tools.get("search")?.description).toBe("Search demo");
		expect(api.getActiveTools()).toContain("search");
		expect(mocks.resolveDirectTools).toHaveBeenLastCalledWith(
			state.config,
			cache,
			"none",
			undefined,
		);
		expect(state.onToolMetadataChanged).toBeTypeOf("function");

		mocks.resolveDirectTools.mockReturnValue([
			{
				...spec,
				description: "Search updated",
				inputSchema: { type: "object", properties: { limit: { type: "number" } } },
			},
		]);
		state.onToolMetadataChanged();
		expect(tools.get("search")?.description).toBe("Search updated");
		expect(tools.get("search")?.parameters.properties).toEqual({ limit: { type: "number" } });
	});

	it("keeps MCP tools searchable without listing them in codemode", async () => {
		const spec = {
			serverName: "demo",
			originalName: "lookup",
			prefixedName: "mcp__demo__lookup",
			description: "Find records",
			inputSchema: { type: "object", properties: { id: { type: "string" } } },
		};
		mocks.resolveCodemodeTools.mockReturnValue([spec]);
		const { default: mcpAdapter } = await import("../src/index.ts");
		const { api, handlers, tools } = createPi();
		mcpAdapter(api);
		await handlers.get("session_start")?.({}, {});
		await Promise.resolve();

		expect(tools.get(spec.prefixedName)).toMatchObject({
			exposure: "deferred",
			namespace: { name: "demo" },
		});
		expect(api.getActiveTools()).not.toContain(spec.prefixedName);
	});

	it("keeps the proxy tool when direct tools are still missing from cache", async () => {
		mocks.loadMcpConfig.mockReturnValue({
			mcpServers: {
				demo: { command: "npx", args: ["-y", "demo-server"], directTools: true },
			},
			settings: { disableProxyTool: true },
		});
		mocks.resolveDirectTools.mockReturnValue([
			{
				serverName: "demo",
				originalName: "search",
				prefixedName: "demo_search",
				description: "Search demo",
			},
		]);
		mocks.getMissingConfiguredDirectToolServers.mockReturnValue(["demo"]);

		const { default: mcpAdapter } = await import("../src/index.ts");
		const { api, handlers } = createPi();
		mcpAdapter(api);
		await handlers.get("session_start")?.({}, {});
		await Promise.resolve();

		expect(api.registerTool).toHaveBeenCalledWith(
			expect.objectContaining({
				name: "demo_search",
				renderResult: expect.any(Function),
				renderShell: "self",
			}),
		);
		expect(api.registerTool).toHaveBeenCalledWith(
			expect.objectContaining({
				name: "mcp",
				renderResult: expect.any(Function),
				renderShell: "self",
			}),
		);
	});

	it("normalizes direct MCP tool schemas before registration", async () => {
		const schema = {
			$schema: "https://json-schema.org/draft/2020-12/schema",
			type: "object",
			properties: {
				query: { type: "string" },
				nested: {
					type: "object",
					additionalProperties: false,
				},
			},
			required: ["query"],
			additionalProperties: false,
		};
		mocks.resolveDirectTools.mockReturnValue([
			{
				serverName: "demo",
				originalName: "search",
				prefixedName: "demo_search",
				description: "Search demo",
				inputSchema: schema,
			},
		]);

		const { default: mcpAdapter } = await import("../src/index.ts");
		const { api, handlers } = createPi();
		mcpAdapter(api);
		await handlers.get("session_start")?.({}, {});
		await Promise.resolve();

		expect(mocks.normalizeDirectToolInputSchema).toHaveBeenCalledWith(schema);
		const directTool = api.registerTool.mock.calls.find(
			(call: any[]) => call[0].name === "demo_search",
		)?.[0];
		expect(directTool.parameters).toMatchObject({
			type: "object",
			properties: {
				query: { type: "string" },
				nested: {
					type: "object",
					additionalProperties: false,
				},
			},
			required: ["query"],
		});
		expect(directTool.parameters).not.toHaveProperty("$schema");
		expect(directTool.parameters).not.toHaveProperty("additionalProperties");
	});

	it("skips the proxy tool once direct tools are fully available", async () => {
		mocks.loadMcpConfig.mockReturnValue({
			mcpServers: {
				demo: { command: "npx", args: ["-y", "demo-server"], directTools: true },
			},
			settings: { disableProxyTool: true },
		});
		mocks.resolveDirectTools.mockReturnValue([
			{
				serverName: "demo",
				originalName: "search",
				prefixedName: "demo_search",
				description: "Search demo",
			},
		]);

		const { default: mcpAdapter } = await import("../src/index.ts");
		const { api, handlers } = createPi();
		mcpAdapter(api);
		await handlers.get("session_start")?.({}, {});
		await Promise.resolve();

		expect(api.registerTool).toHaveBeenCalledWith(
			expect.objectContaining({
				name: "demo_search",
				renderResult: expect.any(Function),
			}),
		);
		expect(api.registerTool).not.toHaveBeenCalledWith(expect.objectContaining({ name: "mcp" }));
	});

	it("routes manual auth actions through the proxy tool", async () => {
		const state = createState();
		mocks.initializeMcp.mockResolvedValue(state);
		mocks.executeAuthStart.mockResolvedValue({ content: [{ type: "text", text: "auth url" }] });
		mocks.executeAuthComplete.mockResolvedValue({ content: [{ type: "text", text: "ok" }] });

		const { default: mcpAdapter } = await import("../src/index.ts");
		const { api, handlers } = createPi();
		mcpAdapter(api);

		const sessionStart = handlers.get("session_start");
		await sessionStart?.({}, {});
		await Promise.resolve();
		await Promise.resolve();

		const proxyTool = api.registerTool.mock.calls.find(
			(call: any[]) => call[0].name === "mcp",
		)?.[0];
		expect(proxyTool).toBeDefined();

		await proxyTool.execute("call-1", { action: "auth-start", server: "demo" });
		await proxyTool.execute("call-2", {
			action: "auth-complete",
			server: "demo",
			args: '{"redirectUrl":"http://localhost:19876/callback?code=abc&state=state"}',
		});

		expect(mocks.executeAuthStart).toHaveBeenCalledWith(state, "demo");
		expect(mocks.executeAuthComplete).toHaveBeenCalledWith(
			state,
			"demo",
			"http://localhost:19876/callback?code=abc&state=state",
		);
	});

	it("does not let a stray ui-messages action shadow a real proxy mode", async () => {
		const state = createState();
		mocks.initializeMcp.mockResolvedValue(state);
		mocks.executeSearch.mockResolvedValue({ content: [{ type: "text", text: "found" }] });
		mocks.executeUiMessages.mockResolvedValue({ content: [{ type: "text", text: "msgs" }] });

		const { default: mcpAdapter } = await import("../src/index.ts");
		const { api, handlers } = createPi();
		mcpAdapter(api);
		await handlers.get("session_start")?.({}, {});
		await Promise.resolve();
		await Promise.resolve();
		const proxyTool = api.registerTool.mock.calls.find(
			(call: any[]) => call[0].name === "mcp",
		)?.[0];

		await proxyTool.execute("call-1", { action: "ui-messages", search: "browser" });
		expect(mocks.executeSearch).toHaveBeenCalledTimes(1);
		expect(mocks.executeUiMessages).not.toHaveBeenCalled();

		await proxyTool.execute("call-2", { action: "ui-messages" });
		expect(mocks.executeUiMessages).toHaveBeenCalledWith(state);
	});

	it("forwards the proxy tool AbortSignal into executeCall", async () => {
		const state = createState();
		mocks.initializeMcp.mockResolvedValue(state);
		mocks.executeCall.mockResolvedValue({ content: [{ type: "text", text: "ok" }] });

		const { default: mcpAdapter } = await import("../src/index.ts");
		const { api, handlers } = createPi();
		mcpAdapter(api);

		const sessionStart = handlers.get("session_start");
		await sessionStart?.({}, {});
		await Promise.resolve();
		await Promise.resolve();

		const proxyTool = api.registerTool.mock.calls.find(
			(call: any[]) => call[0].name === "mcp",
		)?.[0];
		expect(proxyTool).toBeDefined();

		const controller = new AbortController();
		await proxyTool.execute(
			"call-1",
			{ tool: "demo_search", args: '{"q":"hello"}' },
			controller.signal,
		);

		expect(mocks.executeCall).toHaveBeenCalledWith(
			state,
			"demo_search",
			{ q: "hello" },
			undefined,
			expect.any(Function),
			controller.signal,
		);
	});

	it("starts a replacement init immediately and shuts down stale init results", async () => {
		const first = createDeferred<any>();
		const second = createDeferred<any>();
		mocks.initializeMcp.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);

		const { default: mcpAdapter } = await import("../src/index.ts");
		const { api, handlers } = createPi();
		mcpAdapter(api);

		const sessionStart = handlers.get("session_start");
		expect(sessionStart).toBeTypeOf("function");

		await sessionStart?.({}, {});
		expect(mocks.initializeMcp).toHaveBeenCalledTimes(1);
		expect(mocks.shutdownOAuth).toHaveBeenCalledTimes(1);

		await sessionStart?.({}, {});
		expect(mocks.initializeMcp).toHaveBeenCalledTimes(2);
		expect(mocks.shutdownOAuth).toHaveBeenCalledTimes(2);

		const activeState = createState();
		second.resolve(activeState);
		await Promise.resolve();
		await Promise.resolve();

		expect(mocks.updateStatusBar).toHaveBeenCalledWith(activeState);
		expect(activeState.lifecycle.gracefulShutdown).not.toHaveBeenCalled();

		const staleState = createState();
		first.resolve(staleState);
		await Promise.resolve();
		await Promise.resolve();

		expect(mocks.updateStatusBar).not.toHaveBeenCalledWith(staleState);
		expect(mocks.flushMetadataCache).toHaveBeenCalledWith(staleState);
		expect(staleState.lifecycle.gracefulShutdown).toHaveBeenCalledTimes(1);
	});

	it("shuts down OAuth on session_shutdown", async () => {
		const state = createState();
		mocks.initializeMcp.mockResolvedValue(state);

		const { default: mcpAdapter } = await import("../src/index.ts");
		const { api, handlers } = createPi();
		mcpAdapter(api);

		const sessionStart = handlers.get("session_start");
		const sessionShutdown = handlers.get("session_shutdown");

		await sessionStart?.({}, {});
		await Promise.resolve();
		await Promise.resolve();

		mocks.shutdownOAuth.mockClear();

		await sessionShutdown?.();

		expect(mocks.shutdownOAuth).toHaveBeenCalledTimes(1);
	});

	it("manages MCP in /pix, not a /mcp command", async () => {
		const { default: mcpAdapter } = await import("../src/index.ts");
		const { api } = createPi();
		mcpAdapter(api);

		const commandNames = api.registerCommand.mock.calls.map((call: any[]) => call[0]);
		expect(commandNames).not.toContain("mcp");
		expect(commandNames).not.toContain("mcp-auth");
	});

	it("routes MCP diagnostics to Runtime, replaces the sink on restart, and restores headless logs", async () => {
		const { default: mcpAdapter } = await import("../src/index.ts");
		const { api, handlers } = createPi();
		mcpAdapter(api);
		const first = mock();
		const second = mock();
		const consoleWarn = spyOn(console, "warn").mockImplementation(() => {});
		const consoleError = spyOn(console, "error").mockImplementation(() => {});
		try {
			await handlers.get("session_start")?.({}, { hasUI: true, ui: { setWidget: first } });
			logger.error("MCP connection failed", new Error("connection closed"));
			expect(first).toHaveBeenCalledWith("pix-transient-error", expect.any(Function), {
				placement: "aboveEditor",
			});
			const factory = first.mock.calls.at(-1)?.[1];
			const widget = factory(undefined, { fg: (_role: string, value: string) => value });
			expect(widget.render(200).join("\n")).toMatch(
				/Runtime.*error.*MCP connection failed: connection closed/,
			);
			expect(consoleError).not.toHaveBeenCalled();
			for (const level of ["warn", "error"] as const) {
				console[level]("[mcp-sdk] %s", "arbitrary SDK diagnostic");
				const sdkFactory = first.mock.calls.at(-1)?.[1];
				const sdkWidget = sdkFactory(undefined, { fg: (_role: string, value: string) => value });
				expect(sdkWidget.render(200).join("\n")).toMatch(
					/Runtime.*(warning|error).*\[mcp-sdk\] arbitrary SDK diagnostic/,
				);
			}
			expect(consoleWarn).not.toHaveBeenCalled();
			expect(consoleError).not.toHaveBeenCalled();
			first.mockClear();
			console.warn("another extension diagnostic");
			expect(consoleWarn).toHaveBeenCalledWith("another extension diagnostic");
			expect(first).toHaveBeenCalledTimes(0);
			consoleWarn.mockClear();
			await handlers.get("session_start")?.({}, { hasUI: true, ui: { setWidget: second } });
			first.mockClear();
			console.warn("[mcp-sdk] reconnect diagnostic");
			expect(second).toHaveBeenCalledTimes(1);
			expect(first).not.toHaveBeenCalled();
			expect(consoleWarn).not.toHaveBeenCalled();
			await handlers.get("session_shutdown")?.({});
			expect(console.warn).toBe(consoleWarn);
			expect(console.error).toBe(consoleError);
			second.mockClear();
			logger.warn("headless diagnostic");
			expect(consoleWarn).toHaveBeenCalledWith(
				"%s",
				expect.stringContaining("headless diagnostic"),
			);
			expect(second).not.toHaveBeenCalled();
		} finally {
			await handlers.get("session_shutdown")?.({});
			consoleWarn.mockRestore();
			consoleError.mockRestore();
		}
	});

	it("renders initialization errors through the session UI", async () => {
		const state = createState();
		mocks.initializeMcp.mockResolvedValue(state);
		mocks.updateStatusBar.mockImplementation(() => {
			throw new Error("status boom");
		});

		const consoleError = spyOn(console, "error").mockImplementation(() => {});

		try {
			const { default: mcpAdapter } = await import("../src/index.ts");
			const { api, handlers } = createPi();
			mcpAdapter(api);
			const setWidget = mock();

			const sessionStart = handlers.get("session_start");
			expect(sessionStart).toBeTypeOf("function");

			await sessionStart?.({}, { hasUI: true, ui: { setWidget } });
			await Promise.resolve();
			await Promise.resolve();
			await new Promise((resolve) => setImmediate(resolve));

			expect(setWidget).toHaveBeenCalledWith("pix-transient-error", expect.any(Function), {
				placement: "aboveEditor",
			});
			expect(consoleError).not.toHaveBeenCalled();
		} finally {
			consoleError.mockRestore();
		}
	});

	it("registers a tool_result handler that re-flags returned MCP tool failures (and leaves other results alone)", async () => {
		const { default: mcpAdapter } = await import("../src/index.ts");
		const { api, handlers } = createPi();
		mcpAdapter(api);

		const toolResult = handlers.get("tool_result");
		expect(toolResult).toBeDefined();

		// server returned an error result (direct path) -> tagged tool_error
		expect(toolResult?.({ details: { error: "tool_error", server: "demo" } })).toEqual({
			isError: true,
		});
		// the call itself threw and was caught (proxy path) -> tagged call_failed
		expect(
			toolResult?.({ details: { mode: "call", error: "call_failed", message: "boom" } }),
		).toEqual({ isError: true });
		// a precondition code is not a tool-execution failure -> left untouched
		expect(toolResult?.({ details: { error: "auth_required", server: "demo" } })).toBeUndefined();
	});

	const spec = {
		serverName: "demo",
		originalName: "search",
		prefixedName: "demo_search",
		description: "Search demo",
	};
	const tick = () => new Promise((resolve) => setImmediate(resolve));

	async function load(pi = createPi()) {
		const { default: mcpAdapter } = await import("../src/index.ts");
		let settings: { open(ctx: unknown): Promise<void> } | undefined;
		pi.api.events = {
			emit() {},
			on(channel: string, listener: (data: unknown) => void) {
				if (channel !== "pix:settings") return;
				const entries = new Map<string, any>();
				listener(entries);
				settings = entries.get("pix-mcp") ?? settings;
			},
		};
		mcpAdapter(pi.api);
		const start = (ctx: unknown = {}) => pi.handlers.get("session_start")?.({}, ctx);
		const shutdown = () => pi.handlers.get("session_shutdown")?.({});
		return { ...pi, start, shutdown, settings: () => settings! };
	}

	it("registers events in a stable order", async () => {
		const { api } = await load();
		expect(api.registerFlag.mock.calls[0][0]).toBe("mcp-config");
		expect(api.on.mock.calls.map((call: any[]) => call[0])).toEqual([
			"session_start",
			"session_shutdown",
			"tool_result",
		]);
	});

	it("rejects direct tools from a stale or shut down session", async () => {
		const run = mock(async () => "ran");
		mocks.createDirectToolExecutor.mockReturnValue(run);
		mocks.resolveDirectTools.mockReturnValue([spec]);
		const init = createDeferred<any>();
		mocks.initializeMcp.mockReturnValue(init.promise);
		const host = await load();
		await host.start();
		const first = host.tools.get("demo_search");

		const pending = first.execute("1", {});
		init.resolve(createState());
		expect(await pending).toBe("ran");

		await host.start();
		await expect(first.execute("2", {})).rejects.toThrow("belongs to a stale session");
		const second = host.tools.get("demo_search");
		await host.shutdown();
		await expect(second.execute("3", {})).rejects.toThrow("belongs to a stale session");
		expect(run).toHaveBeenCalledTimes(1);
	});

	it("rejects a direct tool that was removed, and one awaiting init across a restart", async () => {
		const state = createState();
		mocks.initializeMcp.mockResolvedValue(state);
		mocks.resolveDirectTools.mockReturnValue([spec]);
		const host = await load();
		await host.start();
		await tick();
		const tool = host.tools.get("demo_search");
		mocks.resolveDirectTools.mockReturnValue([]);
		state.onToolMetadataChanged();
		expect(host.api.getActiveTools()).not.toContain("demo_search");
		await expect(tool.execute("1", {})).rejects.toThrow("is no longer available");

		mocks.resolveDirectTools.mockReturnValue([spec]);
		const init = createDeferred<any>();
		mocks.initializeMcp.mockReturnValue(init.promise);
		await host.start();
		const waiting = host.tools.get("demo_search").execute("2", {});
		await host.start();
		init.resolve(createState());
		await expect(waiting).rejects.toThrow("is no longer available");
	});

	it("ignores metadata changes from a replaced or shut down session", async () => {
		const state = createState();
		mocks.initializeMcp.mockResolvedValue(state);
		const host = await load();
		await host.start();
		await tick();
		const changed = state.onToolMetadataChanged;
		await host.shutdown();
		expect(state.onToolMetadataChanged).toBeUndefined();
		mocks.resolveDirectTools.mockClear();
		changed();
		expect(mocks.resolveDirectTools).not.toHaveBeenCalled();
	});

	it("skips init when a newer session starts during previous-state cleanup", async () => {
		const cleanup = createDeferred<void>();
		mocks.shutdownOAuth.mockReturnValueOnce(cleanup.promise);
		const host = await load();
		const first = host.start();
		await host.start();
		cleanup.resolve();
		await first;
		expect(mocks.initializeMcp).toHaveBeenCalledTimes(1);
	});

	it("reports only the current session's init failure", async () => {
		const stale = Promise.withResolvers<any>();
		mocks.initializeMcp
			.mockReturnValueOnce(stale.promise)
			.mockImplementationOnce(() => Promise.reject(new Error("current boom")));
		const host = await load();
		const setWidget = mock();
		const ctx = { hasUI: true, ui: { setWidget } };
		await host.start(ctx);
		await host.start(ctx);
		await tick();
		const shown = setWidget.mock.calls.length;
		expect(shown).toBeGreaterThan(0);
		stale.reject(new Error("stale boom"));
		await tick();
		expect(setWidget.mock.calls.length).toBe(shown);
		await host.shutdown();
	});

	it("warns about skipped direct tools and ignored config values", async () => {
		mocks.takeSkippedDirectTools.mockReturnValue(["read"]);
		mocks.takeUnsupportedConfigNotes.mockReturnValue(["demo.x"]);
		const warn = spyOn(console, "warn").mockImplementation(() => {});
		try {
			const host = await load();
			await host.start();
			expect(warn).toHaveBeenCalledWith(
				"MCP: skipped 1 direct tool (name collision): read; ignored mcp.json values: demo.x",
			);
		} finally {
			warn.mockRestore();
		}
	});

	it("does not replace a host tool that has the same name", async () => {
		mocks.resolveDirectTools.mockReturnValue([spec]);
		const pi = createPi();
		pi.tools.set("demo_search", { name: "demo_search" });
		const host = await load(pi);
		await host.start();
		expect(mocks.noteSkippedDirectTool).toHaveBeenCalledWith("demo_search");
		expect(host.tools.get("demo_search")).toEqual({ name: "demo_search" });
	});

	it("closes the UI server and still shuts down after a metadata flush error", async () => {
		const state = createState();
		const close = mock();
		state.uiServer = { close };
		mocks.initializeMcp.mockResolvedValue(state);
		mocks.flushMetadataCache.mockImplementation(() => {
			throw new Error("flush boom");
		});
		const warn = spyOn(logger, "warn").mockImplementation(() => {});
		try {
			const host = await load();
			await host.start();
			await tick();
			await host.shutdown();
			expect(close).toHaveBeenCalledWith("session_shutdown");
			expect(state.uiServer).toBeNull();
			expect(state.lifecycle.gracefulShutdown).toHaveBeenCalledTimes(1);
			expect(warn).toHaveBeenCalledWith("MCP: session shutdown cleanup failed: flush boom");
		} finally {
			warn.mockRestore();
		}
	});

	it("answers the proxy tool before init and after a failed init", async () => {
		const init = Promise.withResolvers<any>();
		mocks.initializeMcp.mockReturnValue(init.promise);
		const host = await load();
		const proxy = host.tools.get("mcp");
		expect((await proxy.execute("1", {})).details).toEqual({ error: "not_initialized" });
		await host.start();
		const pending = proxy.execute("2", {});
		init.reject(new Error("boom"));
		expect((await pending).details).toEqual({ error: "init_failed", message: "boom" });
	});

	it("does not revive a replaced session from a caller that awaited its init", async () => {
		const stale = createState();
		const current = createState();
		const staleInit = createDeferred<any>();
		const currentInit = createDeferred<any>();
		mocks.initializeMcp
			.mockReturnValueOnce(staleInit.promise)
			.mockReturnValueOnce(currentInit.promise);
		const host = await load();
		await host.start();
		const call = host.tools.get("mcp").execute("1", {});
		const panel = host.settings().open({ reload: mock() });
		const panelError = panel.then(
			() => "opened",
			(error: Error) => error.message,
		);
		await host.start();
		staleInit.resolve(stale);
		expect((await call)?.details?.error).toBe("init_failed");
		expect(await panelError).toContain("replaced");
		expect(mocks.openMcpPanel).not.toHaveBeenCalled();

		currentInit.resolve(current);
		await tick();
		await host.tools.get("mcp").execute("2", {});
		expect(mocks.executeStatus.mock.calls.map(([state]: any[]) => state)).toEqual([current]);
	});

	it("opens the settings panel after pending init and reloads on change", async () => {
		const state = createState();
		const init = createDeferred<any>();
		mocks.initializeMcp.mockReturnValue(init.promise);
		mocks.openMcpPanel.mockResolvedValue({ configChanged: true });
		const host = await load();
		const ctx = { reload: mock() };
		await expect(host.settings().open(ctx)).rejects.toThrow("MCP not initialized");
		await host.start();
		const pending = host.settings().open(ctx);
		init.resolve(state);
		await pending;
		expect(mocks.openMcpPanel).toHaveBeenCalledWith(state, host.api, ctx, undefined);
		expect(ctx.reload).toHaveBeenCalledTimes(1);
	});
});
