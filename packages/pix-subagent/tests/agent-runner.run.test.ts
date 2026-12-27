/**
 * agent-runner.run.test.ts — characterisation of runAgent() against a fake Pi host.
 */

import { beforeEach, describe, expect, mock, test } from "bun:test";
import { tmpdir } from "node:os";
import * as host from "@xynogen/pix-runtime/host";

type Listener = (event: unknown) => void;
type Obj = Record<string, unknown>;

const log: string[] = [];
const listeners = new Set<Listener>();
let sessionOpts: Obj = {};
let loaderOpts: Obj = {};
let extensions: { path: string; tools: Map<string, unknown> }[] = [];
let onPrompt: (text: string) => Promise<void> = async () => {};
let onBind: () => Promise<void> = async () => {};

const emit = (event: unknown) => {
	for (const fn of listeners) fn(event);
};

const session = {
	messages: [] as unknown[],
	subscribe(fn: Listener) {
		listeners.add(fn);
		return () => listeners.delete(fn);
	},
	setSessionName: (name: string) => log.push(`name:${name}`),
	bindExtensions: async (binding: { onError: (err: Obj) => void }) => {
		binding.onError({ extensionPath: "/x/bad.ts" });
		await onBind();
	},
	prompt: (text: string) => onPrompt(text),
	steer: async () => {
		log.push("steer");
	},
	dispose: () => {
		log.push("dispose");
		listeners.clear();
	},
	abort: async () => {
		log.push("abort");
	},
};

class FakeLoader {
	constructor(private opts: Obj) {
		loaderOpts = opts;
	}
	async reload() {
		const override = this.opts.extensionsOverride as
			| ((base: Obj) => { extensions: typeof extensions })
			| undefined;
		if (override) extensions = override({ extensions }).extensions;
		if (this.opts.noExtensions) extensions = [];
	}
	getExtensions() {
		return { extensions };
	}
}

mock.module("@xynogen/pix-runtime/host", () => ({
	...host,
	DefaultResourceLoader: FakeLoader,
	SessionManager: { inMemory: () => "session-manager" },
	SettingsManager: { create: () => "settings-manager" },
	createAgentSession: async (opts: Obj) => {
		sessionOpts = opts;
		return { session };
	},
}));

const { runAgent } = await import("../src/agent-runner.ts");
const { registerAgents } = await import("../src/agent-types.ts");

const reply = (text: string) => async () => {
	emit({ type: "message_start" });
	emit({ type: "message_update", assistantMessageEvent: { type: "text_delta", delta: text } });
};

const parentModel = { provider: "p", id: "parent" };
const ctx = {
	cwd: tmpdir(),
	model: parentModel,
	modelRegistry: { getAll: () => [], getAvailable: () => [] },
	getSystemPrompt: () => "PARENT",
	sessionManager: {
		getBranch: () => [{ type: "message", message: { role: "user", content: "earlier" } }],
	},
} as never;
const pi = {} as never;

const custom = {
	name: "Custom",
	description: "d",
	builtinToolNames: ["read", "bash", "nope"],
	disallowedTools: ["bash"],
	extensions: ["keep", "gone", "missing"],
	excludeExtensions: ["gone", "typo"],
	extSelectors: ["ext:keep/one", "ext:absent"],
	skills: true,
	model: "no-such-model",
	maxTurns: 1,
	systemPrompt: "CUSTOM",
	promptMode: "replace" as const,
};

beforeEach(() => {
	log.length = 0;
	listeners.clear();
	session.messages = [];
	onBind = async () => {};
	onPrompt = reply("  done  ");
	extensions = [
		{
			path: "/e/keep.ts",
			tools: new Map([
				["one", 1],
				["two", 2],
				["agent", 3],
			]),
		},
		{ path: "/e/gone.ts", tools: new Map([["three", 3]]) },
		{ path: "/e/other.ts", tools: new Map([["four", 4]]) },
	];
	registerAgents(new Map([["Custom", custom]]));
});

describe("runAgent", () => {
	test("default type: session setup, result, and subscription cleanup", async () => {
		const warnings: string[] = [];
		const created: unknown[] = [];
		const result = await runAgent(ctx, "general", "task", {
			pi,
			agentId: "0123456789",
			onWarning: (m) => warnings.push(m),
			onSessionCreated: (s) => created.push(s),
		});

		expect(result).toEqual({
			responseText: "done",
			session: session as never,
			aborted: false,
			steered: false,
		});
		expect(created).toEqual([session]);
		expect(warnings).toEqual(["extension error: /x/bad.ts"]);
		expect(log).toEqual([expect.stringMatching(/^name:.+#01234567$/)]);
		expect(sessionOpts.model).toBe(parentModel);
		expect(sessionOpts.thinkingLevel).toBe("medium");
		expect(sessionOpts.sessionManager).toBe("session-manager");
		expect(sessionOpts.settingsManager).toBe("settings-manager");
		expect(sessionOpts.tools).toContain("read");
		expect(sessionOpts.tools).toContain("four");
		expect(sessionOpts.tools).not.toContain("agent");
		expect(loaderOpts).toMatchObject({
			noExtensions: false,
			noPromptTemplates: true,
			noThemes: true,
			noContextFiles: true,
			extensionsOverride: undefined,
			additionalExtensionPaths: undefined,
		});
		// Only the usage reporter outlives the run.
		expect(listeners.size).toBe(1);
	});

	test("custom config: extension filtering, tool rules, warnings and soft turn limit", async () => {
		const warnings: string[] = [];
		onPrompt = async () => emit({ type: "turn_end" });
		session.messages = [{ role: "assistant", content: [{ type: "text", text: "from history" }] }];

		const result = await runAgent(ctx, "Custom", "task", {
			pi,
			onWarning: (m) => warnings.push(m),
		});

		expect(result.responseText).toBe("from history");
		expect(result.steered).toBe(true);
		expect(result.aborted).toBe(false);
		expect(log).toEqual(["name:Custom", "steer"]);
		expect(sessionOpts.tools).toEqual(["read", "nope", "one"]);
		expect((loaderOpts.systemPromptOverride as () => string)()).toContain("CUSTOM");
		expect(warnings).toEqual([
			'tool "nope" requested by agent "Custom" is not a known built-in',
			'exclude_extensions: "typo" for agent "Custom" did not match any discovered extension',
			'extension "gone" is in both extensions: and exclude_extensions: for agent "Custom" — exclude wins',
			'extension "missing" requested by agent "Custom" was not loaded',
			'ext:absent referenced by agent "Custom" but extension "absent" is not loaded (check extensions:/exclude_extensions:)',
			'agent "Custom" config.model "no-such-model" could not be resolved — using parent model',
			"extension error: /x/bad.ts",
		]);
	});

	test("isolated with an empty allowlist: no extensions, no tools, parent context prefixed", async () => {
		let prompted = "";
		onPrompt = async (text) => {
			prompted = text;
		};
		await runAgent(ctx, "general", "task", {
			pi,
			isolated: true,
			inheritContext: true,
			allowedToolNames: [],
		});
		expect(loaderOpts.noExtensions).toBe(true);
		expect(loaderOpts.noSkills).toBe(true);
		expect(sessionOpts.tools).toEqual([]);
		expect(prompted).toContain("earlier");
		expect(prompted).toEndWith("task");
	});

	test("abort during the prompt reaches the session; listeners are released", async () => {
		const abort = new AbortController();
		onPrompt = async () => {
			abort.abort(new Error("stop"));
		};
		await runAgent(ctx, "general", "task", { pi, signal: abort.signal });
		expect(log.filter((l) => l === "abort")).toHaveLength(1);
		expect(listeners.size).toBe(1);
	});

	test("a failing prompt still releases listeners and the abort hook", async () => {
		const abort = new AbortController();
		onPrompt = async () => {
			throw new Error("boom");
		};
		await expect(runAgent(ctx, "general", "task", { pi, signal: abort.signal })).rejects.toThrow(
			"boom",
		);
		expect(listeners.size).toBe(1);
		abort.abort();
		expect(log).not.toContain("abort");
	});

	test("a failed or aborted startup disposes the session", async () => {
		const abort = new AbortController();
		for (const [bind, signal] of [
			[async () => Promise.reject(new Error("bind failed")), undefined],
			[async () => abort.abort(new Error("early stop")), abort.signal],
		] as const) {
			log.length = 0;
			onBind = bind;
			await expect(runAgent(ctx, "general", "task", { pi, signal })).rejects.toThrow();
			expect(log.filter((l) => l === "dispose")).toHaveLength(1);
			expect(listeners.size).toBe(0);
		}
	});

	test("a failing parent context leaves only the usage reporter attached", async () => {
		const broken = {
			...(ctx as object),
			sessionManager: {
				getBranch: () => {
					throw new Error("no branch");
				},
			},
		} as never;
		await expect(runAgent(broken, "general", "task", { pi, inheritContext: true })).rejects.toThrow(
			"no branch",
		);
		expect(listeners.size).toBe(1);
	});

	test("abort while binding extensions rejects before the session is handed out", async () => {
		const abort = new AbortController();
		let created = false;
		let prompted = false;
		onBind = async () => abort.abort(new Error("early stop"));
		onPrompt = async () => {
			prompted = true;
		};
		await expect(
			runAgent(ctx, "general", "task", {
				pi,
				signal: abort.signal,
				onSessionCreated: () => {
					created = true;
				},
			}),
		).rejects.toThrow("early stop");
		expect({ created, prompted }).toEqual({ created: false, prompted: false });
		expect(log.filter((l) => l === "abort")).toHaveLength(1);
	});
});
