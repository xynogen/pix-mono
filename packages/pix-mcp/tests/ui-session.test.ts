/** Characterisation of `maybeStartUiSession`: the reused and the new session runtimes. */

import { afterEach, beforeEach, describe, expect, it, spyOn } from "bun:test";
import type { CallToolResult } from "@modelcontextprotocol/client";
import * as glimpse from "../src/glimpse-ui.ts";
import type { McpServerManager } from "../src/server-manager.ts";
import type { McpExtensionState } from "../src/state.ts";
import type { UiSessionMessages, UiStreamMode } from "../src/types.ts";
import type { UiResourceHandler } from "../src/ui-resource-handler.ts";
import * as uiServer from "../src/ui-server.ts";
import { maybeStartUiSession } from "../src/ui-session.ts";

type Listener = Parameters<McpServerManager["registerUiStreamListener"]>[1];

const STREAM_KEY = "pi-mcp-adapter/stream";
const META_KEY = "pi-mcp-adapter/stream-token";
const CONTEXT_KEY = "pi-mcp-adapter/stream";

let events: unknown[][] = [];
const listeners = new Map<string, Listener>();
let serverOptions: uiServer.UiServerOptions[] = [];
let spies: { mockRestore: () => void }[] = [];
let glimpseClosed: (() => void) | undefined;
let glimpseFails = false;
const viewerBefore = process.env.MCP_UI_VIEWER;

function fakeHandle(
	options: { serverName: string; toolName: string },
	messages: UiSessionMessages = { prompts: [], intents: [], notifications: [] },
): uiServer.UiServerHandle {
	const record =
		(name: string) =>
		(...args: unknown[]) => {
			events.push([name, ...args]);
		};
	return {
		url: "http://localhost:1/ui",
		port: 1,
		sessionToken: "session",
		serverName: options.serverName,
		toolName: options.toolName,
		close: record("close"),
		sendToolInput: record("input"),
		sendToolResult: record("result"),
		sendResultPatch: record("patch"),
		sendToolCancelled: record("cancelled"),
		sendHostContext: record("hostContext"),
		getSessionMessages: () => messages,
		getStreamSummary: () => undefined,
	};
}

// SAFETY: the fakes carry only the members `ui-session.ts` reads.
function fakeState(): McpExtensionState {
	return {
		uiServer: null,
		completedUiSessions: [],
		manager: {
			registerUiStreamListener: (token: string, listener: Listener) => {
				events.push(["register", token]);
				listeners.set(token, listener);
			},
			removeUiStreamListener: (token: string) => {
				events.push(["remove", token]);
				listeners.delete(token);
			},
		} as McpServerManager,
		uiResourceHandler: {
			readUiResource: async () => {
				events.push(["read"]);
				return { uri: "ui://x", html: "", mimeType: "text/html", meta: {} };
			},
		} as Partial<UiResourceHandler> as UiResourceHandler,
		openBrowser: async (url: string) => {
			events.push(["browser", url]);
		},
		ui: {
			notify: (message: string, level: string) => {
				events.push(["notify", message, level]);
			},
		} as McpExtensionState["ui"],
	} as Partial<McpExtensionState> as McpExtensionState;
}

function request(streamMode?: UiStreamMode) {
	return {
		serverName: "srv",
		toolName: "tool",
		toolArgs: { a: 1 },
		uiResourceUri: "ui://x",
		streamMode,
	};
}

async function start(state: McpExtensionState, streamMode?: UiStreamMode) {
	const runtime = await maybeStartUiSession(state, request(streamMode));
	if (!runtime) throw new Error("expected a runtime");
	return runtime;
}

/** Open a session with no stream, then clear the log, so the next start reuses it. */
async function openExisting(state: McpExtensionState) {
	await start(state);
	events = [];
}

const text = (value: string): CallToolResult => ({ content: [{ type: "text", text: value }] });

function sequences(name: string): unknown[] {
	return events
		.filter((event) => event[0] === name)
		.map((event) => {
			const result = event[1] as CallToolResult;
			const content = result.structuredContent as Record<string, { sequence: number }>;
			return content[STREAM_KEY]?.sequence;
		});
}

function notifyPatch(token: string | undefined, serverName: string) {
	listeners.get(token ?? "")?.(serverName, {
		result: text("from-server"),
	} as Parameters<Listener>[1]);
}

beforeEach(() => {
	events = [];
	serverOptions = [];
	listeners.clear();
	glimpseClosed = undefined;
	glimpseFails = false;
	process.env.MCP_UI_VIEWER = "browser";
	spies = [
		spyOn(uiServer, "startUiServer").mockImplementation(async (options) => {
			events.push(["start"]);
			serverOptions.push(options);
			return fakeHandle(options);
		}),
		spyOn(glimpse, "openGlimpseWindow").mockImplementation(async (_html, options) => {
			if (glimpseFails) throw new Error("no glimpse");
			events.push(["glimpse", options.title, options.width, options.height]);
			glimpseClosed = options.onClosed;
			return { close: () => events.push(["glimpseClose"]) } as Awaited<
				ReturnType<typeof glimpse.openGlimpseWindow>
			>;
		}),
	];
});

afterEach(() => {
	for (const spy of spies) spy.mockRestore();
	if (viewerBefore === undefined) delete process.env.MCP_UI_VIEWER;
	else process.env.MCP_UI_VIEWER = viewerBefore;
});

describe("new UI session", () => {
	it("starts a plain session without a stream", async () => {
		const state = fakeState();
		const runtime = await start(state);

		expect(events).toEqual([["read"], ["start"], ["browser", "http://localhost:1/ui"]]);
		expect(serverOptions[0]?.toolArgs).toEqual({ a: 1 });
		expect(serverOptions[0]?.hostContext).toBeUndefined();
		expect(runtime).toMatchObject({
			serverName: "srv",
			toolName: "tool",
			reused: false,
			streamId: undefined,
			streamToken: undefined,
			streamMode: undefined,
			requestMeta: undefined,
			url: "http://localhost:1/ui",
		});
		events = [];
		const result = text("done");
		runtime.sendToolResult(result);
		expect(events[0]?.[1]).toBe(result);
	});

	it("streams patches and the result in sequence, and cancels without one", async () => {
		const state = fakeState();
		const runtime = await start(state, "stream-first");
		const token = runtime.streamToken as string;

		expect(events).toEqual([
			["read"],
			["start"],
			["register", token],
			["browser", "http://localhost:1/ui"],
		]);
		expect(runtime.streamId).not.toBe(token);
		expect(runtime.requestMeta).toEqual({ [META_KEY]: token });
		expect(serverOptions[0]?.toolArgs).toEqual({});
		expect(serverOptions[0]?.hostContext).toEqual({
			[CONTEXT_KEY]: {
				mode: "stream-first",
				streamId: runtime.streamId,
				intermediateResultPatches: true,
				partialInput: false,
			},
		});

		events = [];
		notifyPatch(token, "other");
		notifyPatch(token, "srv");
		runtime.sendResultPatch(text("patch"));
		runtime.sendToolResult(text("result"));
		runtime.sendToolCancelled("stop");
		runtime.sendResultPatch(text("after"));

		expect(events.map((event) => event[0])).toEqual([
			"patch",
			"patch",
			"result",
			"cancelled",
			"patch",
		]);
		expect(events[3]).toEqual(["cancelled", "stop"]);
		expect(sequences("patch")).toEqual([1, 2, 4]);
		expect(sequences("result")).toEqual([3]);
	});

	it("keeps tool args for an eager stream", async () => {
		await start(fakeState(), "eager");
		expect(serverOptions[0]?.toolArgs).toEqual({ a: 1 });
	});

	it("close removes the listener, closes the server and goes inactive", async () => {
		const runtime = await start(fakeState(), "eager");
		expect(runtime.isActive()).toBe(true);
		events = [];

		runtime.close("why");
		runtime.sendToolResult(text("x"));
		runtime.sendResultPatch(text("x"));
		runtime.sendToolCancelled("x");

		expect(runtime.isActive()).toBe(false);
		expect(events).toEqual([
			["remove", runtime.streamToken],
			["close", "why"],
		]);
	});

	it("ignores sends once the server is replaced", async () => {
		const state = fakeState();
		const runtime = await start(state, "eager");
		state.uiServer = null;
		events = [];

		runtime.sendToolResult(text("x"));
		runtime.sendResultPatch(text("x"));
		runtime.sendToolCancelled("x");
		notifyPatch(runtime.streamToken, "srv");

		expect(runtime.isActive()).toBe(false);
		expect(events).toEqual([]);
	});

	it("replaces the old server and window before it starts the next", async () => {
		process.env.MCP_UI_VIEWER = "glimpse";
		const state = fakeState();
		await start(state);
		expect(events.at(-1)).toEqual(["glimpse", "MCP · srv · tool", 1000, 800]);
		events = [];

		await maybeStartUiSession(state, { ...request(), toolName: "next" });

		expect(events.slice(0, 4)).toEqual([
			["read"],
			["close", "replaced"],
			["glimpseClose"],
			["start"],
		]);
		serverOptions[1]?.onComplete?.("done");
	});

	it("on complete stores the session, clears state and closes the window", async () => {
		process.env.MCP_UI_VIEWER = "glimpse";
		spies[0]?.mockRestore();
		spies[0] = spyOn(uiServer, "startUiServer").mockImplementation(async (options) => {
			serverOptions.push(options);
			return fakeHandle(options, { prompts: ["hi"], intents: [], notifications: [] });
		});
		const state = fakeState();
		const runtime = await start(state, "eager");
		for (let i = 0; i < 10; i++) {
			state.completedUiSessions.push({
				serverName: "srv",
				toolName: "tool",
				completedAt: new Date(),
				reason: `old-${i}`,
				messages: { prompts: [], intents: [], notifications: [] },
			});
		}
		events = [];
		glimpseClosed?.();
		expect(events).toEqual([["close", "glimpse-closed"]]);
		events = [];

		serverOptions[0]?.onComplete?.("done");

		expect(events).toEqual([["remove", runtime.streamToken], ["glimpseClose"]]);
		expect(state.uiServer).toBeNull();
		expect(runtime.isActive()).toBe(false);
		expect(state.completedUiSessions).toHaveLength(10);
		expect(state.completedUiSessions.at(-1)).toMatchObject({
			serverName: "srv",
			toolName: "tool",
			reason: "done",
		});
		events = [];
		glimpseClosed?.();
		expect(events).toEqual([]);
	});

	it("forwards UI prompts and intents to the agent, notifications to the user", async () => {
		const state = fakeState();
		state.sendMessage = (...args: unknown[]) => {
			events.push(["send", ...args]);
		};
		await start(state);
		events = [];
		const onMessage = serverOptions[0]?.onMessage;
		onMessage?.({ type: "prompt", prompt: "hi" });
		onMessage?.({ type: "intent", intent: "buy", params: { n: 1 } });
		onMessage?.({ type: "intent", intent: "go" });
		onMessage?.({ type: "intent" });
		onMessage?.({ type: "notify", message: "note" });

		const send = (customType: string, body: string, display: string, details: object) => [
			"send",
			{
				customType,
				content: [{ type: "text", text: body }],
				display,
				details: { server: "srv", tool: "tool", ...details },
			},
			{ triggerTurn: true },
		];
		expect(events).toEqual([
			send("mcp-ui-prompt", 'User sent prompt from srv UI: "hi"', "UI Prompt: hi", {
				prompt: "hi",
			}),
			send("mcp-ui-intent", 'User triggered intent from srv UI: buy {"n":1}', "UI Intent: buy", {
				intent: "buy",
				params: { n: 1 },
			}),
			send("mcp-ui-intent", "User triggered intent from srv UI: go", "UI Intent: go", {
				intent: "go",
				params: undefined,
			}),
			["notify", "[srv] note", "info"],
		]);
	});

	it("falls back to the browser and reports a browser failure", async () => {
		process.env.MCP_UI_VIEWER = "glimpse";
		glimpseFails = true;
		const state = fakeState();
		state.openBrowser = async () => {
			throw new Error("boom");
		};
		await start(state);

		expect(events.filter((event) => event[0] === "notify")).toEqual([
			["notify", "MCP UI browser open failed: boom", "warning"],
			["notify", "Open manually: http://localhost:1/ui", "info"],
		]);
	});

	it("returns null and warns when the start fails", async () => {
		spies[0]?.mockRestore();
		spies[0] = spyOn(uiServer, "startUiServer").mockRejectedValue(new Error("no port"));
		const state = fakeState();

		expect(await maybeStartUiSession(state, request("eager"))).toBeNull();
		expect(events).toEqual([
			["read"],
			["notify", "MCP UI unavailable for tool (srv): no port", "warning"],
		]);
		expect(state.uiServer).toBeNull();
	});

	it("survives a late complete after the start fails", async () => {
		spies[0]?.mockRestore();
		spies[0] = spyOn(uiServer, "startUiServer").mockImplementation(async (options) => {
			serverOptions.push(options);
			throw new Error("no port");
		});

		expect(await maybeStartUiSession(fakeState(), request("eager"))).toBeNull();
		// The server watchdog outlives a failed listen and still reports the session as stale.
		expect(() => serverOptions[0]?.onComplete?.("stale")).not.toThrow();
	});

	it("rethrows a URL elicitation", async () => {
		const error = Object.assign(new Error("elicit"), {
			[Symbol.for("mcp.sdk.errorBrands")]: new Set(["mcp.UrlElicitationRequiredError"]),
		});
		const state = fakeState();
		state.uiResourceHandler.readUiResource = async () => {
			throw error;
		};
		await expect(maybeStartUiSession(state, request())).rejects.toBe(error);
	});
});

describe("reused UI session", () => {
	it("sends the input, then listens, and starts nothing", async () => {
		const state = fakeState();
		await openExisting(state);
		const runtime = await start(state, "stream-first");
		const token = runtime.streamToken as string;

		expect(events).toEqual([
			["input", { a: 1 }],
			["register", token],
		]);
		expect(runtime).toMatchObject({
			reused: true,
			streamMode: "stream-first",
			requestMeta: { [META_KEY]: token },
			url: "http://localhost:1/ui",
		});
		expect(serverOptions).toHaveLength(1);
	});

	it("streams, and sends a cancel as a sequenced tool result", async () => {
		const state = fakeState();
		await openExisting(state);
		const runtime = await start(state, "eager");
		events = [];

		notifyPatch(runtime.streamToken, "other");
		notifyPatch(runtime.streamToken, "srv");
		runtime.sendResultPatch(text("patch"));
		runtime.sendToolResult(text("result"));
		runtime.sendToolCancelled("stop");

		expect(events.map((event) => event[0])).toEqual(["patch", "patch", "result", "result"]);
		expect(sequences("patch")).toEqual([1, 2]);
		expect(sequences("result")).toEqual([3, 4]);
		expect(events[3]?.[1]).toMatchObject({
			isError: true,
			content: [{ type: "text", text: "stop" }],
		});
	});

	it("close removes the listener but leaves the server open", async () => {
		const state = fakeState();
		await openExisting(state);
		const runtime = await start(state, "eager");
		events = [];

		runtime.close("why");
		runtime.sendToolResult(text("x"));
		runtime.sendResultPatch(text("x"));
		runtime.sendToolCancelled("x");

		expect(runtime.isActive()).toBe(false);
		expect(events).toEqual([["remove", runtime.streamToken]]);
	});

	it("has no token, listener or envelope without a stream", async () => {
		const state = fakeState();
		await openExisting(state);
		const runtime = await start(state);
		const result = text("done");
		runtime.sendToolResult(result);
		runtime.close();

		expect(runtime.requestMeta).toBeUndefined();
		expect(events).toEqual([
			["input", { a: 1 }],
			["result", result],
		]);
	});

	it("returns null and warns when the input cannot be sent", async () => {
		const state = fakeState();
		await openExisting(state);
		if (state.uiServer) {
			state.uiServer.sendToolInput = () => {
				throw new Error("gone");
			};
		}

		expect(await maybeStartUiSession(state, request("eager"))).toBeNull();
		expect(events).toEqual([["notify", "MCP UI unavailable for tool (srv): gone", "warning"]]);
	});
});
