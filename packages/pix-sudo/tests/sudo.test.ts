import { describe, expect, jest, spyOn, test } from "bun:test";
import * as platform from "@xynogen/pix-runtime/platform";
import { detectAuthFailure, filterSudoPrompt } from "../src/lib.ts";

// ── filterSudoPrompt ─────────────────────────────────────────────────────────

describe("filterSudoPrompt", () => {
	test("strips standard sudo password prompt line", () => {
		const raw = "[sudo] password for alice:\ncommand output here";
		expect(filterSudoPrompt(raw)).not.toContain("[sudo] password");
		expect(filterSudoPrompt(raw)).toContain("command output here");
	});

	test("strips prompt with different username", () => {
		const raw = "[sudo] password for root:\nsome error";
		expect(filterSudoPrompt(raw)).not.toContain("[sudo]");
	});

	test("case-insensitive match", () => {
		const raw = "[SUDO] Password for bob:\nok";
		expect(filterSudoPrompt(raw)).not.toContain("[SUDO]");
	});

	test("preserves non-prompt stderr lines", () => {
		const raw = "real error: file not found\n[sudo] password for x:\nanother line";
		const out = filterSudoPrompt(raw);
		expect(out).toContain("real error: file not found");
		expect(out).toContain("another line");
		expect(out).not.toContain("[sudo] password");
	});

	test("empty string returns empty string", () => {
		expect(filterSudoPrompt("")).toBe("");
	});

	test("no prompt lines unchanged", () => {
		const raw = "stdout line\nstderr line";
		expect(filterSudoPrompt(raw)).toBe(raw);
	});
});

// ── detectAuthFailure ────────────────────────────────────────────────────────

describe("detectAuthFailure", () => {
	test("code 0 is never an auth failure", () => {
		expect(detectAuthFailure(0, "incorrect password")).toBe(false);
		expect(detectAuthFailure(0, "authentication failure")).toBe(false);
		expect(detectAuthFailure(0, "sorry, try again")).toBe(false);
	});

	test("detects 'incorrect password' in stderr", () => {
		expect(detectAuthFailure(1, "sudo: incorrect password")).toBe(true);
	});

	test("detects 'authentication failure' in stderr", () => {
		expect(detectAuthFailure(1, "pam: authentication failure")).toBe(true);
	});

	test("detects 'sorry,' in stderr (sudo try-again message)", () => {
		expect(detectAuthFailure(1, "Sorry, try again.")).toBe(true);
	});

	test("detects '3 incorrect password attempts'", () => {
		expect(detectAuthFailure(1, "sudo: 3 incorrect password attempts")).toBe(true);
	});

	test("non-zero exit with unrelated stderr is not auth failure", () => {
		expect(detectAuthFailure(1, "No such file or directory")).toBe(false);
		expect(detectAuthFailure(127, "command not found")).toBe(false);
	});

	test("case-insensitive for 'incorrect password'", () => {
		expect(detectAuthFailure(1, "Incorrect Password")).toBe(true);
	});

	test("case-insensitive for 'authentication failure'", () => {
		expect(detectAuthFailure(1, "Authentication Failure")).toBe(true);
	});

	test("empty stderr with non-zero code is not auth failure", () => {
		expect(detectAuthFailure(1, "")).toBe(false);
	});
});

// ── execute integration (mock host) ──────────────────────────────────────────
//
// Tests the full execute() path with a fake ExtensionAPI + fake UI.
// No real sudo is spawned — runWithSudo is never reached unless the overlay
// resolves with choice="allow" + a non-blank password.
//
// UI shape after the shared pix-pretty overlay refactor:
//   ctx.ui.custom()  — one overlay covering both confirm + password stages
//                      resolves { action: "approved"|"denied"|"timeout", password? }
//   ctx.ui.notify()  — fire-and-forget (swallowed in mock)

import { mock } from "bun:test";
import { createEventBus } from "@earendil-works/pi-coding-agent";
import { setUnattendedMode } from "@xynogen/pix-runtime";
import { updateConfig } from "@xynogen/pix-runtime/config";
import { sudoSection } from "@xynogen/pix-runtime/sections";
import type { SudoResult } from "../src/lib.ts";

// Swappable runWithSudo stub — index.ts imports the mocked module.
// Default throws so any unstubbed sudo call is an obvious test bug.
let sudoMock: (cmd: string, pw: string) => Promise<SudoResult> = async () => {
	throw new Error("runWithSudo not stubbed for this test");
};
let validationMock: (pw: string) => Promise<SudoResult> = async () => ({
	stdout: "",
	stderr: "",
	code: 0,
});
// Default: no cached ticket — the password stage runs (matches most tests).
let ticketMock = false;
mock.module("../src/lib.ts", () => {
	const actual = require("../src/lib.ts");
	return {
		...actual,
		runWithSudo: (c: string, p: string) => sudoMock(c, p),
		validateSudoPassword: (p: string) => validationMock(p),
		hasValidTicket: async () => ticketMock,
	};
});

import { COLLAPSED_TOOL_GLYPH, padIcon } from "@xynogen/pix-pretty/render-row";
import { terminalWidth } from "@xynogen/pix-pretty/utils";
import registerSudo from "../src/index.ts";

// Minimal theme stub: returns text unchanged so assertions match plain strings.
const stubTheme = {
	fg: (_color: string, t: string) => t,
	bold: (t: string) => t,
	bg: (_color: string, t: string) => t,
};

const stubTui = { requestRender: () => {} };

interface OverlayResult {
	action: "approved" | "denied" | "timeout";
	password?: string;
}

type CustomCb<T> = (
	tui: typeof stubTui,
	theme: typeof stubTheme,
	kb: undefined,
	done: (v: T) => void,
) => {
	render: (w: number) => readonly string[];
	invalidate: () => void;
	handleInput: (d: string) => void;
};

type SudoToolResult = {
	content: Array<{ type: string; text: string }>;
	details: Record<string, unknown>;
	isError?: boolean;
};

type UpdateFn = (result: SudoToolResult) => void;

type ExecuteFn = (
	id: string,
	params: { command: string; reason?: string },
	signal: AbortSignal | undefined,
	onUpdate: UpdateFn | undefined,
	ctx: {
		hasUI: boolean;
		ui: {
			custom: <T>(cb: CustomCb<T>, opts?: { overlay?: boolean }) => Promise<T | undefined>;
			notify: (msg: string, level: string) => void;
			theme: typeof stubTheme;
		};
	},
) => Promise<SudoToolResult>;

type RenderComponent = {
	render: (width: number) => readonly string[];
};

type SudoToolDefinition = {
	name: string;
	execute: ExecuteFn;
	renderCall?: (...args: unknown[]) => RenderComponent;
	renderResult?: (...args: unknown[]) => RenderComponent;
};

function makeHost(onState?: (state: string) => void) {
	let captured: SudoToolDefinition | null = null;
	const events = createEventBus();
	if (onState) {
		events.on("pix:agent-state", (event) => onState((event as { state: string }).state));
	}
	const pi = {
		events,
		registerTool(def: SudoToolDefinition) {
			captured = def;
		},
	} as never;
	const os = spyOn(platform, "currentPlatform").mockReturnValue(
		platform.hostPlatform({ platform: "linux" }),
	);
	try {
		registerSudo(pi);
	} finally {
		os.mockRestore();
	}
	return {
		events,
		get execute(): ExecuteFn {
			if (!captured) throw new Error("tool not registered");
			return captured.execute;
		},
		get renderCall() {
			if (!captured?.renderCall) throw new Error("renderCall not registered");
			return captured.renderCall;
		},
		get renderResult() {
			if (!captured?.renderResult) throw new Error("renderResult not registered");
			return captured.renderResult;
		},
	};
}

function rendered(component: RenderComponent): string {
	// Rows are padded to terminalWidth() by fillToolBackground; render at the same width
	// so the baked line fits exactly (a fixed width wider/narrower than terminalWidth()
	// would wrap or clip, flaking the one-line assertions under a real tty).
	return component.render(terminalWidth()).join("\n");
}

function renderResult(
	host: ReturnType<typeof makeHost>,
	result: SudoToolResult,
	expanded: boolean,
	state: Record<string, unknown> = { collapsed: true },
): string {
	return rendered(
		host.renderResult(result, { expanded, isPartial: false }, stubTheme, {
			expanded,
			isError: result.isError === true,
			invalidate: () => {},
			state,
		}),
	);
}

function renderOpenResult(
	host: ReturnType<typeof makeHost>,
	result: SudoToolResult,
	isPartial = false,
): string {
	return rendered(
		host.renderResult(result, { expanded: true, isPartial }, stubTheme, {
			expanded: true,
			isError: result.isError === true,
			invalidate: () => {},
			state: {},
		}),
	);
}

/**
 * overlayResult — what ctx.ui.custom() resolves to.
 *   action="approved" + non-blank password     => runs sudo
 *   action="denied"                            => cancelled by user
 *   action="timeout"                           => auto-denied
 *   action="approved" + blank/missing password => cancelled
 *
 * onCustom — called with rendered lines after the component renders once.
 */
function makeCtx(
	opts: {
		hasUI?: boolean;
		overlayResult?: OverlayResult;
		overlayResults?: OverlayResult[];
		onCustom?: (lines: readonly string[]) => void;
		/** Keys sent before the first Enter, e.g. arrow-down to pick a later choice. */
		selectKeys?: string;
	} = {},
) {
	const overlayResults = opts.overlayResults ?? [opts.overlayResult ?? { action: "denied" }];
	let overlayIndex = 0;
	return {
		hasUI: opts.hasUI ?? true,
		ui: {
			custom: async <T>(cb: CustomCb<T>): Promise<T | undefined> => {
				let completed: T | undefined;
				let validationFinished: (() => void) | undefined;
				const comp = cb(
					{
						requestRender: () => {
							if (comp.render(80).join("\n").includes("Incorrect password")) validationFinished?.();
						},
					},
					stubTheme,
					undefined,
					(value: T) => {
						completed = value;
						validationFinished?.();
					},
				);
				try {
					const lines = comp.render(80);
					opts.onCustom?.(lines);

					// Multi-result tests drive the real two-stage overlay so validation and
					// retries occur while this single custom component remains mounted.
					if (
						opts.overlayResults ||
						(overlayResults[0]?.action === "approved" &&
							Boolean(overlayResults[0].password?.trim()))
					) {
						if (opts.selectKeys) comp.handleInput(opts.selectKeys);
						comp.handleInput("\r");
						if (completed) return completed;
						for (const result of overlayResults) {
							if (result.action !== "approved") return result as T;
							comp.handleInput(result.password ?? "");
							const validated = new Promise<void>((resolve) => {
								validationFinished = resolve;
							});
							comp.handleInput("\r");
							await validated;
							if (completed) return completed;
						}
						return completed;
					}

					const result = overlayResults[Math.min(overlayIndex, overlayResults.length - 1)];
					overlayIndex += 1;
					return result as T;
				} finally {
					comp.handleInput("\x1b");
				}
			},
			notify: (_msg: string, _level: string) => {},
			theme: stubTheme,
		},
	};
}

function makePendingCtx() {
	const ctx = makeCtx();
	let live: ReturnType<CustomCb<OverlayResult>> | undefined;
	let opened: (() => void) | undefined;
	const ready = new Promise<void>((resolve) => {
		opened = resolve;
	});
	ctx.ui.custom = <T>(cb: CustomCb<T>) =>
		new Promise<T | undefined>((resolve) => {
			live = cb(stubTui, stubTheme, undefined, resolve);
			live.render(80);
			opened?.();
		});
	return {
		ctx,
		ready,
		get component() {
			if (!live) throw new Error("overlay not opened");
			return live;
		},
	};
}

function text(result: { content: Array<{ type: string; text: string }> }) {
	return result.content.map((c) => c.text).join("\n");
}

describe("sudo_run tool execute()", () => {
	test("reports blocked while waiting for root approval", async () => {
		const states: string[] = [];
		const host = makeHost((state) => states.push(state));
		await host.execute(
			"id",
			{ command: "whoami" },
			undefined,
			undefined,
			makeCtx({ overlayResult: { action: "denied" } }),
		);
		expect(states).toEqual(["blocked", "idle"]);
	});

	test("AFK mode denies immediately without opening UI", async () => {
		const host = makeHost();
		setUnattendedMode(host.events, "afk");
		let opened = false;
		const result = await host.execute(
			"id",
			{ command: "whoami" },
			undefined,
			undefined,
			makeCtx({
				onCustom: () => {
					opened = true;
				},
			}),
		);
		expect(opened).toBe(false);
		expect(text(result)).toContain("denied immediately");
		expect(result.details.outcome).toBe("denied");
	});

	test("no UI returns error immediately", async () => {
		const host = makeHost();
		const result = await host.execute(
			"id",
			{ command: "whoami" },
			undefined,
			undefined,
			makeCtx({ hasUI: false }),
		);
		expect(result.isError).toBe(true);
		expect(text(result)).toContain("no UI available");
	});

	test("YOLO + cached ticket auto-approves without opening the overlay", async () => {
		ticketMock = true;
		sudoMock = async () => ({ stdout: "root", stderr: "", code: 0 });
		const states: string[] = [];
		const host = makeHost((state) => states.push(state));
		setUnattendedMode(host.events, "yolo");
		let opened = false;
		const result = await host.execute(
			"id",
			{ command: "whoami" },
			undefined,
			undefined,
			makeCtx({
				onCustom: () => {
					opened = true;
				},
			}),
		);
		ticketMock = false;
		sudoMock = async () => {
			throw new Error("runWithSudo not stubbed for this test");
		};
		expect(opened).toBe(false);
		expect(states).toEqual([]);
		expect(result.details.outcome).toBe("success");
		expect(text(result)).toContain("root");
	});

	test("YOLO WITHOUT a cached ticket still prompts for the password", async () => {
		ticketMock = false;
		const states: string[] = [];
		const host = makeHost((state) => states.push(state));
		setUnattendedMode(host.events, "yolo");
		let opened = false;
		const result = await host.execute(
			"id",
			{ command: "whoami" },
			undefined,
			undefined,
			makeCtx({
				overlayResult: { action: "denied" },
				onCustom: () => {
					opened = true;
				},
			}),
		);
		expect(opened).toBe(true); // no ticket => cannot auto-type password => overlay shown
		expect(states).toEqual(["blocked", "idle"]);
		expect(text(result)).toContain("Denied by user");
	});

	test("session root choice is offered only under nuclear", async () => {
		const seen: Record<string, string> = {};
		for (const mode of ["off", "yolo", "nuclear"] as const) {
			const host = makeHost();
			setUnattendedMode(host.events, mode);
			await host.execute(
				"id",
				{ command: "whoami" },
				undefined,
				undefined,
				makeCtx({
					onCustom: (lines) => {
						seen[mode] = lines.join("\n");
					},
				}),
			);
		}
		expect(seen.off).not.toContain("Allow — root this session");
		expect(seen.yolo).not.toContain("Allow — root this session");
		expect(seen.nuclear).toContain("Allow — root this session");
	});

	test("nuclear session root: one prompt, then no prompt until nuclear is off", async () => {
		validationMock = async () => ({ stdout: "", stderr: "", code: 0 });
		const runs: string[] = [];
		sudoMock = async (command, password) => {
			runs.push(`${command}:${password}`);
			return { stdout: "root", stderr: "", code: 0 };
		};
		const host = makeHost();
		setUnattendedMode(host.events, "nuclear");
		let opened = 0;
		const run = (command: string, overlayResult?: OverlayResult, selectKeys?: string) =>
			host.execute(
				"id",
				{ command },
				undefined,
				undefined,
				makeCtx({
					...(overlayResult ? { overlayResult } : {}),
					...(selectKeys ? { selectKeys } : {}),
					onCustom: () => {
						opened += 1;
					},
				}),
			);

		// Arrow-down picks "Allow — root this session", then the password.
		await run("first", { action: "approved", password: "pw" }, "\x1b[B");
		await run("second");
		expect(opened).toBe(1);
		expect(runs).toEqual(["first:pw", "second:pw"]);

		// Leaving nuclear forgets the allowance: the next call asks again (confirm only,
		// the validated password is still remembered).
		setUnattendedMode(host.events, "off");
		await run("third", { action: "denied" });
		expect(opened).toBe(2);
		// Back in nuclear, the remembered password acts like a cached ticket: auto-approved.
		setUnattendedMode(host.events, "nuclear");
		await run("fourth");
		expect(opened).toBe(2);
		expect(runs).toEqual(["first:pw", "second:pw", "fourth:pw"]);
	});

	test("action=denied => cancelled", async () => {
		const host = makeHost();
		const result = await host.execute(
			"id",
			{ command: "whoami" },
			undefined,
			undefined,
			makeCtx({ overlayResult: { action: "denied" } }),
		);
		expect(text(result)).toContain("Denied by user");
		expect(result.isError).toBeUndefined();
	});

	test("action=timeout => cancelled", async () => {
		const host = makeHost();
		const result = await host.execute(
			"id",
			{ command: "whoami" },
			undefined,
			undefined,
			makeCtx({ overlayResult: { action: "timeout" } }),
		);
		expect(text(result)).toContain("Timed out");
		expect(result.isError).toBeUndefined();
	});

	test("action=approved + blank password => cancelled", async () => {
		const host = makeHost();
		const result = await host.execute(
			"id",
			{ command: "whoami" },
			undefined,
			undefined,
			makeCtx({ overlayResult: { action: "approved", password: "" } }),
		);
		expect(text(result)).toContain("no password entered");
		expect(result.isError).toBeUndefined();
	});

	test("action=approved + whitespace password => cancelled", async () => {
		const host = makeHost();
		const result = await host.execute(
			"id",
			{ command: "whoami" },
			undefined,
			undefined,
			makeCtx({ overlayResult: { action: "approved", password: "   " } }),
		);
		expect(text(result)).toContain("no password entered");
	});

	test("action=approved + undefined password => cancelled", async () => {
		const host = makeHost();
		const result = await host.execute(
			"id",
			{ command: "whoami" },
			undefined,
			undefined,
			makeCtx({ overlayResult: { action: "approved", password: undefined } }),
		);
		expect(text(result)).toContain("no password entered");
		expect(result.isError).toBeUndefined();
	});

	test("action=approved + password => runs sudo (happy path)", async () => {
		sudoMock = async () => ({ stdout: "root", stderr: "", code: 0 });
		const host = makeHost();
		const result = await host.execute(
			"id",
			{ command: "whoami" },
			undefined,
			undefined,
			makeCtx({ overlayResult: { action: "approved", password: "hunter2" } }),
		);
		expect(text(result)).toContain("Exit code: 0");
		expect(text(result)).toContain("root");
		expect(result.isError).toBe(false);
	});

	test("wrong password is prompted three times before auth failure", async () => {
		let attempts = 0;
		validationMock = async () => {
			attempts += 1;
			return { stdout: "", stderr: "sudo: incorrect password", code: 1 };
		};
		let ran = false;
		sudoMock = async () => {
			ran = true;
			return { stdout: "root", stderr: "", code: 0 };
		};
		const host = makeHost();
		let overlayCount = 0;
		const result = await host.execute(
			"id",
			{ command: "whoami" },
			undefined,
			undefined,
			makeCtx({
				overlayResults: [
					{ action: "approved", password: "wrong-1" },
					{ action: "approved", password: "wrong-2" },
					{ action: "approved", password: "wrong-3" },
				],
				onCustom: () => {
					overlayCount += 1;
				},
			}),
		);
		expect(attempts).toBe(3);
		expect(ran).toBe(false);
		expect(overlayCount).toBe(1);
		expect(text(result)).toContain("authentication failed after 3 attempts");
		expect(result.isError).toBe(true);
	});

	test("correct password on a retry runs successfully", async () => {
		const seenPasswords: string[] = [];
		validationMock = async (password) => {
			seenPasswords.push(password);
			return password === "correct"
				? { stdout: "", stderr: "", code: 0 }
				: { stdout: "", stderr: "Sorry, try again.", code: 1 };
		};
		sudoMock = async () => ({ stdout: "root", stderr: "", code: 0 });
		const host = makeHost();
		const result = await host.execute(
			"id",
			{ command: "whoami" },
			undefined,
			undefined,
			makeCtx({
				overlayResults: [
					{ action: "approved", password: "wrong" },
					{ action: "approved", password: "correct" },
				],
			}),
		);
		expect(seenPasswords).toEqual(["wrong", "correct"]);
		expect(text(result)).toContain("Exit code: 0");
		expect(text(result)).toContain("root");
		expect(result.isError).toBe(false);
	});

	test("password validation is separate from command execution", async () => {
		const events: string[] = [];
		validationMock = async (password) => {
			events.push(`validate:${password}`);
			return { stdout: "", stderr: "", code: 0 };
		};
		sudoMock = async (command, password) => {
			events.push(`run:${command}:${password}`);
			return { stdout: "done", stderr: "", code: 0 };
		};
		const host = makeHost();
		const result = await host.execute(
			"id",
			{ command: "slow-command" },
			undefined,
			undefined,
			makeCtx({ overlayResult: { action: "approved", password: "secret" } }),
		);
		expect(events).toEqual(["validate:secret", "run:slow-command:secret"]);
		expect(text(result)).toContain("done");
	});

	test("cached ticket => confirm only, runs sudo with empty password", async () => {
		ticketMock = true;
		let seenPassword: string | undefined;
		sudoMock = async (_c, pw) => {
			seenPassword = pw;
			return { stdout: "root", stderr: "", code: 0 };
		};
		try {
			const host = makeHost();
			// No password supplied — confirm-only overlay returns just the action.
			const result = await host.execute(
				"id",
				{ command: "whoami" },
				undefined,
				undefined,
				makeCtx({ overlayResult: { action: "approved" } }),
			);
			expect(text(result)).toContain("Exit code: 0");
			expect(result.isError).toBe(false);
			expect(seenPassword).toBe("");
		} finally {
			ticketMock = false;
		}
	});

	describe("remembered password", () => {
		const TTL_MS = 30 * 60_000;

		/** Host + runner that records `command:password` and each overlay screen. */
		function setup() {
			validationMock = async () => ({ stdout: "", stderr: "", code: 0 });
			const state = { reject: false, runs: [] as string[], screens: [] as string[] };
			sudoMock = async (command, password) => {
				state.runs.push(`${command}:${password}`);
				return state.reject
					? { stdout: "", stderr: "sudo: incorrect password", code: 1 }
					: { stdout: "root", stderr: "", code: 0 };
			};
			const host = makeHost();
			const run = (command: string, overlayResult: OverlayResult = { action: "approved" }) =>
				host.execute(
					"id",
					{ command },
					undefined,
					undefined,
					makeCtx({
						overlayResult,
						onCustom: (lines) => state.screens.push(lines.join("\n")),
					}),
				);
			return { host, run, state };
		}

		test("next call confirms only and reuses the password", async () => {
			const { run, state } = setup();
			await run("first", { action: "approved", password: "pw" });
			const second = await run("second");
			expect(state.runs).toEqual(["first:pw", "second:pw"]);
			expect(state.screens).toHaveLength(2);
			expect(state.screens[0]).not.toContain("no password needed");
			expect(state.screens[1]).toContain("no password needed");
			expect(second.isError).toBe(false);
		});

		test("deny still blocks while a password is remembered", async () => {
			const { run, state } = setup();
			await run("first", { action: "approved", password: "pw" });
			const denied = await run("second", { action: "denied" });
			expect(text(denied)).toContain("Denied by user");
			expect(state.runs).toEqual(["first:pw"]);
		});

		test("expires after 30 minutes idle, and each successful run renews it", async () => {
			let now = 1_000_000;
			const clock = spyOn(Date, "now").mockImplementation(() => now);
			try {
				const { run, state } = setup();
				await run("first", { action: "approved", password: "pw" });
				now += TTL_MS - 1;
				await run("renews");
				now += TTL_MS - 1; // within 30 min of the renewal, not of the first entry
				await run("still-remembered");
				expect(state.screens.slice(1).every((s) => s.includes("no password needed"))).toBe(true);

				now += TTL_MS;
				await run("expired", { action: "denied" });
				expect(state.screens[3]).not.toContain("no password needed");
				expect(state.runs).toEqual(["first:pw", "renews:pw", "still-remembered:pw"]);
			} finally {
				clock.mockRestore();
			}
		});

		test("a password sudo rejects is forgotten", async () => {
			const { run, state } = setup();
			await run("first", { action: "approved", password: "pw" });
			state.reject = true;
			const rejected = await run("second");
			expect(rejected.details.errorKind).toBe("authentication");
			await run("third", { action: "denied" });
			expect(state.screens[2]).not.toContain("no password needed");
			expect(state.runs).toEqual(["first:pw", "second:pw"]);
		});

		test("YOLO auto-approves with a remembered password", async () => {
			const { host, run, state } = setup();
			await run("first", { action: "approved", password: "pw" });
			setUnattendedMode(host.events, "yolo");
			await run("second");
			expect(state.screens).toHaveLength(1);
			expect(state.runs).toEqual(["first:pw", "second:pw"]);
		});

		test("a new session (/new) does not inherit it", async () => {
			const first = setup();
			await first.run("first", { action: "approved", password: "pw" });
			const next = setup();
			await next.run("second", { action: "denied" });
			expect(next.state.screens[0]).not.toContain("no password needed");
			expect(next.state.runs).toEqual([]);
		});
	});

	test("cached ticket => deny still blocks", async () => {
		ticketMock = true;
		sudoMock = async () => {
			throw new Error("must not run sudo when denied");
		};
		try {
			const host = makeHost();
			const result = await host.execute(
				"id",
				{ command: "whoami" },
				undefined,
				undefined,
				makeCtx({ overlayResult: { action: "denied" } }),
			);
			expect(text(result)).toContain("Denied by user");
		} finally {
			ticketMock = false;
		}
	});

	test("returns structured outcomes and compact terminal rows", async () => {
		validationMock = async () => ({ stdout: "", stderr: "", code: 0 });

		const successHost = makeHost();
		sudoMock = async () => ({
			stdout: Array.from({ length: 18 }, (_, i) => `installed ${i + 1}`).join("\n"),
			stderr: "",
			code: 0,
		});
		const success = await successHost.execute(
			"id",
			{ command: "apt install ripgrep", reason: "Install ripgrep" },
			undefined,
			undefined,
			makeCtx({ overlayResult: { action: "approved", password: "secret-value" } }),
		);
		expect(success.details).toMatchObject({
			_type: "sudoResult",
			command: "apt install ripgrep",
			reason: "Install ripgrep",
			outcome: "success",
			exitCode: 0,
			lineCount: 18,
			truncated: false,
		});
		// Markers are width-normalized (padIcon) so 1-cell and 2-cell glyphs align.
		expect(renderResult(successHost, success, false)).toContain(
			`${padIcon(COLLAPSED_TOOL_GLYPH.success)} sudo · exit 0 · 18 lines · apt install ripgrep`,
		);

		const deniedHost = makeHost();
		const denied = await deniedHost.execute(
			"id",
			{ command: "systemctl restart foo" },
			undefined,
			undefined,
			makeCtx({ overlayResult: { action: "denied" } }),
		);
		expect(denied.details).toMatchObject({ outcome: "denied", cancellationKind: "denied" });
		expect(renderResult(deniedHost, denied, false)).toContain(
			`${padIcon(COLLAPSED_TOOL_GLYPH.error)} sudo · denied · systemctl restart foo`,
		);

		const timeoutHost = makeHost();
		const timedOut = await timeoutHost.execute(
			"id",
			{ command: "apt update" },
			undefined,
			undefined,
			makeCtx({ overlayResult: { action: "timeout" } }),
		);
		expect(timedOut.details).toMatchObject({ outcome: "timed-out", cancellationKind: "timeout" });
		expect(renderResult(timeoutHost, timedOut, false)).toContain(
			`${padIcon(COLLAPSED_TOOL_GLYPH.error)} sudo · timed out · apt update`,
		);

		const failedHost = makeHost();
		sudoMock = async () => ({
			stdout: "",
			stderr: Array.from({ length: 12 }, (_, i) => `error ${i + 1}`).join("\n"),
			code: 1,
		});
		const failed = await failedHost.execute(
			"id",
			{ command: "apt update" },
			undefined,
			undefined,
			makeCtx({ overlayResult: { action: "approved", password: "secret-value" } }),
		);
		expect(failed.details).toMatchObject({
			outcome: "error",
			exitCode: 1,
			lineCount: 12,
			errorKind: "exit-code",
		});
		expect(renderResult(failedHost, failed, false)).toContain(
			`${padIcon(COLLAPSED_TOOL_GLYPH.error)} sudo · exit 1 · 12 lines · apt update`,
		);
	});

	test("frames every open terminal outcome red except successful results", () => {
		const host = makeHost();
		const makeResult = (outcome: string, isError = false): SudoToolResult => ({
			content: [{ type: "text", text: outcome }],
			details: { _type: "sudoResult", command: "id", outcome },
			isError,
		});

		expect(renderOpenResult(host, makeResult("success"))).toContain("───");
		for (const outcome of ["error", "denied", "timed-out", "cancelled"]) {
			expect(renderOpenResult(host, makeResult(outcome, outcome === "error"))).toContain("───");
		}
		expect(renderOpenResult(host, makeResult("running"), true).split("\n")).toEqual([
			expect.stringContaining("running"),
		]);
	});

	test("frames generic completed results by status", () => {
		const host = makeHost();
		const success: SudoToolResult = {
			content: [{ type: "text", text: "done" }],
			details: {},
		};
		const error: SudoToolResult = {
			content: [{ type: "text", text: "failed" }],
			details: {},
			isError: true,
		};

		expect(renderOpenResult(host, success)).toContain("───");
		expect(renderOpenResult(host, error)).toContain("───");
	});

	test("sanitizes multiline commands in compact rows", async () => {
		validationMock = async () => ({ stdout: "", stderr: "", code: 0 });
		sudoMock = async () => ({ stdout: "done", stderr: "", code: 0 });
		const host = makeHost();
		const result = await host.execute(
			"id",
			{ command: "apt update\nprintf injected" },
			undefined,
			undefined,
			makeCtx({ overlayResult: { action: "approved", password: "secret-value" } }),
		);
		const compact = renderResult(host, result, false);
		expect(compact).toContain("apt update printf injected");
		expect(compact.split("\n")).toHaveLength(1);
	});

	test("expanded results restore exact output and call rows", async () => {
		validationMock = async () => ({ stdout: "", stderr: "", code: 0 });
		sudoMock = async () => ({ stdout: "original stdout", stderr: "original stderr", code: 0 });
		const host = makeHost();
		const result = await host.execute(
			"id",
			{ command: "printf output", reason: "Verify output rendering" },
			undefined,
			undefined,
			makeCtx({ overlayResult: { action: "approved", password: "do-not-render-me" } }),
		);

		const state = { collapsed: true };
		const collapsedCall = rendered(
			host.renderCall({ command: "printf output", reason: "Verify output rendering" }, stubTheme, {
				expanded: false,
				state,
				invalidate: () => {},
			}),
		);
		const expandedCall = rendered(
			host.renderCall({ command: "printf output", reason: "Verify output rendering" }, stubTheme, {
				expanded: true,
				state,
				invalidate: () => {},
			}),
		);

		expect(collapsedCall).toBe("");
		expect(expandedCall).toContain("sudo · printf output");
		const expandedResult = renderResult(host, result, true, state);
		expect(expandedResult).toContain("original stdout");
		expect(expandedResult).toContain("original stderr");
		expect(JSON.stringify(result.details)).not.toContain("do-not-render-me");
		expect(expandedCall).not.toContain("do-not-render-me");
		expect(expandedResult).not.toContain("do-not-render-me");
	});

	test("publishes only awaiting-approval and running updates before completion", async () => {
		validationMock = async () => ({ stdout: "", stderr: "", code: 0 });
		sudoMock = async () => ({ stdout: "done", stderr: "", code: 0 });
		const updates: SudoToolResult[] = [];
		const host = makeHost();
		await host.execute(
			"id",
			{ command: "apt update", reason: "Refresh package indexes" },
			undefined,
			(update) => updates.push(update),
			makeCtx({ overlayResult: { action: "approved", password: "secret-value" } }),
		);

		expect(updates.map((update) => update.details.outcome)).toEqual([
			"awaiting-approval",
			"running",
		]);
		expect(JSON.stringify(updates)).not.toContain("secret-value");
	});

	test("command stays in the tool card, not the approval popup", async () => {
		const host = makeHost();
		const popup: string[] = [];
		const command = "printf first\nprintf second";
		await host.execute(
			"id",
			{ command },
			undefined,
			undefined,
			makeCtx({
				overlayResult: { action: "denied" },
				onCustom: (lines) => popup.push(...lines),
			}),
		);
		expect(popup.join("\n")).toContain("Review the command in the tool card below.");
		expect(popup.join("\n")).not.toContain("printf");
		const call = rendered(
			host.renderCall({ command }, stubTheme, {
				expanded: true,
				state: {},
				invalidate() {},
			}),
		);
		expect(call).toMatch(/sudo[\s\S]*printf first[\s\S]*printf second/);
	});

	test("overlay renders the reason when provided", async () => {
		const host = makeHost();
		const rendered: string[] = [];
		await host.execute(
			"id",
			{
				command: "chmod 755 /usr/local/bin/foo",
				reason: "Make binary executable",
			},
			undefined,
			undefined,
			makeCtx({
				overlayResult: { action: "denied" },
				onCustom: (lines) => rendered.push(...lines),
			}),
		);
		expect(rendered.join("\n")).toContain("Make binary executable");
	});

	test("overlay shows fallback when no reason provided", async () => {
		const host = makeHost();
		const rendered: string[] = [];
		await host.execute(
			"id",
			{ command: "id" },
			undefined,
			undefined,
			makeCtx({
				overlayResult: { action: "denied" },
				onCustom: (lines) => rendered.push(...lines),
			}),
		);
		expect(rendered.join("\n")).toContain("No reason provided");
	});
});

describe("sudo prompt timeout setting", () => {
	test.each([false, true])("keeps the default 60-second timeout (cached=%s)", async (cached) => {
		ticketMock = cached;
		jest.useFakeTimers();
		const ui = makePendingCtx();
		try {
			const pending = makeHost().execute("id", { command: "whoami" }, undefined, undefined, ui.ctx);
			await ui.ready;
			expect(ui.component.render(80).join("\n")).toContain("auto-deny in 60s");
			jest.advanceTimersByTime(60_000);
			expect((await pending).details).toMatchObject({
				outcome: "timed-out",
				cancellationKind: "timeout",
			});
		} finally {
			jest.useRealTimers();
			ticketMock = false;
		}
	});

	test.each([
		false,
		true,
	])("waits without executing until cancelled when disabled (cached=%s)", async (cached) => {
		await updateConfig(sudoSection, { promptTimeoutEnabled: false });
		ticketMock = cached;
		const run = mock(async () => ({ stdout: "", stderr: "", code: 0 }));
		sudoMock = run;
		const controller = new AbortController();
		const ui = makePendingCtx();
		jest.useFakeTimers();
		try {
			const pending = makeHost().execute(
				"id",
				{ command: "whoami" },
				controller.signal,
				undefined,
				ui.ctx,
			);
			let settled = false;
			void pending.then(() => {
				settled = true;
			});
			await ui.ready;
			expect(ui.component.render(80).join("\n")).not.toContain("auto-deny in");
			jest.advanceTimersByTime(300_000);
			await Promise.resolve();
			expect(settled).toBe(false);
			expect(run).not.toHaveBeenCalled();
			if (cached) controller.abort();
			else ui.component.handleInput("\x1b");
			expect((await pending).details.cancellationKind).toBe(cached ? "aborted" : "denied");
			expect(run).not.toHaveBeenCalled();
		} finally {
			controller.abort();
			jest.useRealTimers();
			ticketMock = false;
			await updateConfig(sudoSection, { promptTimeoutEnabled: true });
		}
	});

	test.each([
		false,
		true,
	])("still requires approval before executing when disabled (cached=%s)", async (cached) => {
		await updateConfig(sudoSection, { promptTimeoutEnabled: false });
		ticketMock = cached;
		const run = mock(async () => ({ stdout: "root", stderr: "", code: 0 }));
		sudoMock = run;
		try {
			const result = await makeHost().execute(
				"id",
				{ command: "whoami" },
				undefined,
				undefined,
				makeCtx({ overlayResult: { action: "approved", password: "pw" } }),
			);
			expect(result.details.outcome).toBe("success");
			expect(run).toHaveBeenCalledTimes(1);
			expect(run).toHaveBeenCalledWith("whoami", cached ? "" : "pw");
		} finally {
			ticketMock = false;
			await updateConfig(sudoSection, { promptTimeoutEnabled: true });
		}
	});
});

describe("platform guard", () => {
	test("registers sudo_run on POSIX and skips it on Windows", () => {
		const os = spyOn(platform, "currentPlatform");
		const registered = (name: NodeJS.Platform) => {
			os.mockReturnValue(platform.hostPlatform({ platform: name }));
			const names: string[] = [];
			registerSudo({
				events: createEventBus(),
				registerTool: (d: { name: string }) => names.push(d.name),
			} as never);
			return names;
		};
		try {
			expect(registered("linux")).toEqual(["sudo_run"]);
			expect(registered("darwin")).toEqual(["sudo_run"]);
			expect(registered("win32")).toEqual([]);
		} finally {
			os.mockRestore();
		}
	});
});
