import { describe, expect, test } from "bun:test";
import { createEventBus } from "@earendil-works/pi-coding-agent";
import { setUnattendedMode } from "@xynogen/pix-runtime";
import { grantGate } from "@xynogen/pix-runtime/gate-grant";
import registerGate from "../src/index.ts";

/** One bash call in a subagent session (no UI) whose parent answers `answer`. */
async function run(
	command: string,
	commands: string[],
	answer = "Deny",
	mode?: "afk",
	reason?: string,
) {
	const handlers: Array<(event: any, ctx: any) => Promise<any>> = [];
	registerGate({
		events: createEventBus(),
		registerCommand() {},
		on(event: string, handler: (event: any, ctx: any) => Promise<any>) {
			if (event === "tool_call") handlers.push(handler);
		},
	} as never);
	const asked: string[] = [];
	const events = createEventBus();
	if (mode) setUnattendedMode(events, mode);
	const revoke = grantGate("child", {
		ui: {
			notify() {},
			custom: async () => undefined,
			select: async (title: string, options: string[]) => {
				asked.push(title);
				return options.find((o) => o.startsWith(answer));
			},
			theme: { fg: (_c: string, text: string) => text },
		} as never,
		events,
		commands,
		label: "general#1",
	});
	const ctx = {
		hasUI: false,
		sessionManager: { getSessionId: () => "child" },
		ui: { notify() {}, theme: { fg: (_c: string, text: string) => text } },
	};
	let blocked = false;
	try {
		for (const handler of handlers)
			blocked ||= !!(await handler({ toolName: "bash", input: { command, reason } }, ctx))?.block;
	} finally {
		revoke();
	}
	return { blocked, asked: asked.length, title: asked[0] };
}

describe("subagent gate grant", () => {
	test("runs a granted command without a dialog", async () => {
		expect(await run("rm -rf /tmp/x", ["rm -rf /tmp/x"])).toMatchObject({
			blocked: false,
			asked: 0,
		});
	});

	test("asks the parent for anything outside the grant", async () => {
		expect(await run("rm -rf build", ["rm -rf /tmp/x"])).toMatchObject({ blocked: true, asked: 1 });
		expect(await run("rm -rf build", [], "Allow")).toMatchObject({ blocked: false, asked: 1 });
	});

	test("a grant never covers critical commands or protected paths", async () => {
		expect((await run("rm -rf /", ["rm *"])).asked).toBe(1);
		expect((await run("cat .npmrc", ["cat *"])).asked).toBe(1);
	});

	test("the parent's AFK mode still denies", async () => {
		expect(await run("rm -rf build", [], "Allow", "afk")).toMatchObject({
			blocked: true,
			asked: 0,
		});
	});

	test("shows the intent and the subagent on the card", async () => {
		const { title } = await run("rm -rf build", [], "Deny", undefined, "clear the build");
		expect(title).toContain("AI intent: clear the build");
		expect(title).toContain("subagent general\\#1");
	});
});
