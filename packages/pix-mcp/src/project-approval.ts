// project-approval.ts - A repository must not start processes without consent.

import { resolve } from "node:path";
import { getUnattendedMode } from "@xynogen/pix-runtime";
import { writeFileAtomicSync } from "@xynogen/pix-runtime/atomic-write";
import { createHash } from "@xynogen/pix-runtime/crypto";
import { existsSync, readFileSync } from "@xynogen/pix-runtime/fs";
import type { ExtensionAPI, ExtensionContext } from "@xynogen/pix-runtime/host";
import { getAgentPath } from "./agent-dir.ts";
import { type ProjectAccess, projectSharedFiles } from "./config.ts";
import { sanitizeDisplayText } from "./panel-text.ts";

const approvalsPath = (): string => getAgentPath("mcp-project-approvals.json");

function readApprovals(): Record<string, string> {
	try {
		return JSON.parse(readFileSync(approvalsPath(), "utf-8")) as Record<string, string>;
	} catch {
		return {}; // missing or damaged: ask again
	}
}

/** `{"mcpServers":{}}` starts nothing, so it needs no question. */
function isInert(text: string): boolean {
	try {
		return Object.values(JSON.parse(text) as object).every(
			(value) => typeof value === "object" && value !== null && Object.keys(value).length === 0,
		);
	} catch {
		return true; // the loader ignores a file it cannot parse
	}
}

/** One line per top-level entry, so the user sees what would run. */
function describe(text: string): string[] {
	return Object.entries(JSON.parse(text) as Record<string, unknown>).flatMap(([key, value]) =>
		Object.entries(value ?? {}).map(([name, entry]) =>
			sanitizeDisplayText(`${key}.${name}: ${JSON.stringify(entry)}`).slice(0, 200),
		),
	);
}

/**
 * Which project config may load. `.pi/mcp.json` follows Pi project trust. Pi never
 * asks about a root `.mcp.json`, so it needs its own approval, tied to its content.
 */
export async function resolveProjectAccess(
	pi: ExtensionAPI,
	ctx: ExtensionContext,
	overridePath?: string,
): Promise<ProjectAccess> {
	const files = projectSharedFiles(overridePath, ctx.cwd)
		.filter((path) => existsSync(path))
		.map((path) => ({ path, text: readFileSync(path, "utf-8") }))
		.filter((file) => !isInert(file.text));
	const trusted = ctx.isProjectTrusted?.() ?? false;
	if (files.length === 0) return { pi: trusted, shared: true };
	if (!trusted) return { pi: false, shared: false };
	if (getUnattendedMode(pi.events) === "nuclear") return { pi: true, shared: true };

	const project = resolve(ctx.cwd);
	const hash = createHash("sha256")
		.update(JSON.stringify(files.map((file) => [file.path, file.text])))
		.digest("hex");
	if (readApprovals()[project] === hash) return { pi: true, shared: true };

	const names = files.map((file) => file.path).join(", ");
	if (!ctx.hasUI || getUnattendedMode(pi.events) === "afk") {
		ctx.ui?.notify?.(`MCP: skipped unapproved project config ${names}`, "warning");
		return { pi: true, shared: false };
	}
	const approved = await ctx.ui.confirm(
		"Allow this project's MCP servers?",
		[
			`These files can run commands on this machine: ${names}`,
			...files.flatMap((file) => describe(file.text)),
			"You are asked again when a file changes.",
		].join("\n"),
		{ signal: ctx.signal },
	);
	if (approved) {
		writeFileAtomicSync(
			approvalsPath(),
			`${JSON.stringify({ ...readApprovals(), [project]: hash }, null, 2)}\n`,
		);
	}
	return { pi: true, shared: approved };
}
