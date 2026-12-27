import { describe, expect, it, mock } from "bun:test";
import { serverConnector } from "../src/connect.ts";
import { createDirectToolExecutor } from "../src/direct-tools.ts";
import { executeCall, executeConnect } from "../src/proxy-modes.ts";

/** A server that is not connected until `manager.connect` runs. Uses the real init.ts. */
function disconnectedState(client: Record<string, unknown> = {}) {
	let connection: unknown;
	const connected = {
		status: "connected",
		tools: [{ name: "search", description: "Search" }],
		resources: [],
		client,
	};
	return {
		config: { settings: {}, mcpServers: { demo: { command: "demo" } } },
		manager: {
			getConnection: mock(() => connection),
			getAllConnections: mock(() => new Map()),
			connect: mock(async () => {
				connection = connected;
				return connected;
			}),
			close: mock(async () => {
				connection = undefined;
			}),
			touch: mock(),
			incrementInFlight: mock(),
			decrementInFlight: mock(),
		},
		toolMetadata: new Map(),
		failureTracker: new Map(),
		completedUiSessions: [],
		onToolMetadataChanged: mock(),
	} as any;
}

const okClient = {
	callTool: mock(async () => ({ isError: false, content: [{ type: "text", text: "ok" }] })),
};

describe("metadata change notification", () => {
	it("notifies once after an explicit connect", async () => {
		const state = disconnectedState();

		await executeConnect(state, "demo");

		expect(state.onToolMetadataChanged).toHaveBeenCalledTimes(1);
	});

	it("notifies once after the proxy call reconnects", async () => {
		const state = disconnectedState(okClient);
		state.toolMetadata.set("demo", [{ name: "demo_search", originalName: "search" }]);

		await executeCall(state, "demo_search", {}, "demo");

		expect(state.manager.connect).toHaveBeenCalledTimes(1);
		expect(state.onToolMetadataChanged).toHaveBeenCalledTimes(1);
	});
});

describe("already connected", () => {
	it("leaves tool metadata alone on a proxy call", async () => {
		const state = disconnectedState(okClient);
		await state.manager.connect();
		const cached = [{ name: "demo_old", originalName: "old" }];
		state.toolMetadata.set("demo", cached);

		await executeCall(state, "demo_old", {}, "demo");

		expect(state.toolMetadata.get("demo")).toBe(cached);
	});
});

describe("auto-auth", () => {
	it("runs at most once per request, across servers", async () => {
		const server = { url: "https://api.example.com/mcp", auth: "oauth" };
		const state = disconnectedState();
		state.config = { settings: { autoAuth: true }, mcpServers: { one: server, two: server } };
		state.manager.getConnection = () => ({ status: "needs-auth" });
		const connect = serverConnector(state, undefined, "Server");

		// Without a UI the browser flow fails before it starts; only the first server tries it.
		expect(await connect("one")).toMatchObject({ reason: "auth_failed" });
		expect(await connect("two")).toMatchObject({
			reason: "auth_required",
			autoAuthAttempted: true,
		});
	});
});

describe("cancelling a running call", () => {
	const hangingClient = { callTool: () => new Promise<never>(() => {}) };
	const spec = {
		serverName: "demo",
		originalName: "search",
		prefixedName: "demo_search",
		description: "Search",
	};

	async function cancel(run: (signal: AbortSignal) => Promise<{ details: unknown }>) {
		const controller = new AbortController();
		const inFlight = run(controller.signal);
		await Bun.sleep(5);
		controller.abort(new Error("user cancelled"));
		return (await inFlight).details;
	}

	it("reports a cancelled proxy call as aborted", async () => {
		const state = disconnectedState(hangingClient);
		await state.manager.connect();
		state.toolMetadata.set("demo", [{ name: "demo_search", originalName: "search" }]);

		const details = await cancel((signal) =>
			executeCall(state, "demo_search", {}, "demo", undefined, signal),
		);

		expect(details).toMatchObject({ mode: "call", error: "aborted", message: "user cancelled" });
	});

	it("reports a cancelled direct call as aborted", async () => {
		const state = disconnectedState(hangingClient);
		const execute = createDirectToolExecutor(
			() => state,
			() => null,
			spec,
		);

		const details = await cancel((signal) =>
			execute("id", {}, signal, undefined, undefined as any),
		);

		expect(details).toMatchObject({ error: "aborted", server: "demo" });
	});

	it("keeps a server failure or timeout as call_failed", async () => {
		const state = disconnectedState({
			callTool: async () => {
				throw new Error("Request timed out");
			},
		});
		const execute = createDirectToolExecutor(
			() => state,
			() => null,
			spec,
		);

		const result = await execute("id", {}, new AbortController().signal, undefined, {} as any);

		expect(result.details).toMatchObject({ error: "call_failed", server: "demo" });
	});
});
