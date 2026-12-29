/**
 * What a subagent's gate may use from its parent: the dialogs, the unattended mode and the
 * commands the user approved at spawn. The key is the child's session id, which the model
 * never chooses. On `globalThis` because parent and child load separate module copies.
 */

import type { EventBus, ExtensionContext } from "@earendil-works/pi-coding-agent";

export interface GateGrant {
	ui: ExtensionContext["ui"];
	events: EventBus;
	/** Exact commands, or prefixes that end in ` *`. */
	commands: string[];
	label: string;
}

type Store = { grants: Map<string, GateGrant>; queue: Promise<unknown> };

function store(): Store {
	const global = globalThis as { __pixGateGrants?: Store };
	global.__pixGateGrants ??= { grants: new Map(), queue: Promise.resolve() };
	return global.__pixGateGrants;
}

/** Returns the revoke function. */
export function grantGate(sessionId: string, grant: GateGrant): () => void {
	store().grants.set(sessionId, grant);
	return () => {
		store().grants.delete(sessionId);
	};
}

export function gateGrant(sessionId: string): GateGrant | undefined {
	return store().grants.get(sessionId);
}

/** One dialog at a time, so parallel subagents do not stack prompts. */
export function queueGatePrompt<T>(prompt: () => Promise<T>): Promise<T> {
	const state = store();
	const next = state.queue.then(prompt, prompt);
	state.queue = next.catch(() => {});
	return next;
}

/** A trailing `2>&1` and `| head` or `| tail` only shape the output. */
const OUTPUT_SUFFIX = /(\s+2>&1)?(\s*\|\s*(head|tail)(\s+-n?\s*\d+)?)?\s*$/;

/** True when one approved entry covers the whole command. Chains and redirects never match. */
export function isGranted(command: string, commands: string[]): boolean {
	const bare = command.trim().replace(OUTPUT_SUFFIX, "");
	if (/[;&|`\n<>]|\$\(/.test(bare)) return false;
	return commands.some((entry) =>
		entry.endsWith(" *") ? bare.startsWith(entry.slice(0, -1)) : bare === entry,
	);
}
