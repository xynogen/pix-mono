import { describe, expect, test } from "bun:test";
import { createEventBus } from "@earendil-works/pi-coding-agent";
import registerUnattended, {
	confirmYoloConsent,
	getMode,
	modelScore,
	setMode,
	unattendedBanner,
	YOLO_MIN_SCORE,
} from "../src/unattended.ts";

describe("unattended mode state", () => {
	test("setMode updates one session", () => {
		const events = createEventBus();
		setMode(events, "afk");
		expect(getMode(events)).toBe("afk");

		setMode(events, "yolo");
		expect(getMode(events)).toBe("yolo");

		setMode(events, "off");
		expect(getMode(events)).toBe("off");
	});
});

describe("modelScore", () => {
	test("returns null for an empty / off-catalog model", () => {
		expect(modelScore({ model: undefined })).toBeNull();
		expect(modelScore({ model: { id: "definitely-not-a-real-model-xyz" } })).toBeNull();
	});
});

describe("unattendedBanner", () => {
	test("off => no banner", () => {
		const events = createEventBus();
		setMode(events, "off");
		expect(unattendedBanner(events)).toBeUndefined();
	});

	test("afk banner names auto-deny of red and root", () => {
		const events = createEventBus();
		setMode(events, "afk");
		const b = unattendedBanner(events) ?? "";
		expect(b).toContain('mode="afk"');
		expect(b).toContain("auto-DENY");
	});

	test("yolo banner demands red/root self-justification", () => {
		const events = createEventBus();
		setMode(events, "yolo");
		const b = unattendedBanner(events) ?? "";
		expect(b).toContain('mode="yolo"');
		expect(b).toContain("blast radius");
		expect(b).toContain("reversible");
	});
});

describe("YOLO score threshold", () => {
	test("is a sane capability floor", () => {
		expect(YOLO_MIN_SCORE).toBe(75);
	});
});

describe("confirmYoloConsent (session gate)", () => {
	test("short-circuits true once consent is recorded for the session", async () => {
		const events = createEventBus();
		const { setYoloConsent } = await import("@xynogen/pix-runtime");
		setYoloConsent(events, true);
		// No ui passed: if it did not short-circuit it would return false.
		expect(await confirmYoloConsent(events, {})).toBe(true);
	});

	test("refuses when there is no ui to render the warning", async () => {
		expect(await confirmYoloConsent(createEventBus(), {})).toBe(false);
	});
});

describe("unattended in an RPC client", () => {
	test("status has no theme color and each run repeats the mode", async () => {
		const events = createEventBus();
		const handlers = new Map<string, (event: object, ctx: object) => unknown>();
		const commands = new Map<string, { handler: (args: string, ctx: object) => unknown }>();
		registerUnattended({
			events,
			on: (name: string, fn: (event: object, ctx: object) => unknown) => handlers.set(name, fn),
			registerCommand: (name: string, def: { handler: (args: string, ctx: object) => unknown }) =>
				commands.set(name, def),
		} as never);
		const statuses: (string | undefined)[] = [];
		const notes: string[] = [];
		const ctx = {
			mode: "rpc",
			ui: {
				theme: { fg: (_color: string, text: string) => `<c>${text}` },
				setStatus: (_key: string, text?: string) => statuses.push(text),
				notify: (text: string, type?: string) => notes.push(`${type}:${text}`),
			},
		};
		await commands.get("afk")?.handler("", ctx);
		handlers.get("before_agent_start")?.({ systemPrompt: "" }, ctx);
		expect(statuses.join()).not.toContain("<c>");
		expect(notes).toContain("warning:AFK mode is active.");
	});
});
