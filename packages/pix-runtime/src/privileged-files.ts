import { createHash } from "node:crypto";
import { dirname } from "node:path";
import type { EditOperations, WriteOperations } from "@earendil-works/pi-coding-agent";
import { editText, type FileView, readText, writeText } from "./files.ts";
import { initHashline } from "./hashline.ts";

const MAX_FILE_BYTES = 50 * 1024 * 1024;
const quote = (value: string) => `'${value.replaceAll("'", `'\\''`)}'`;
const digest = (data: Buffer) => createHash("sha256").update(data).digest("hex");
export type PrivilegedRunner = (
	command: string,
	input?: string,
) => Promise<{ code: number; stdout: string; stderr: string }>;

/** Root file I/O for local sudo or remote SSH sudo. The caller owns approval and credentials. */
export async function privilegedFile(...args: Parameters<typeof privilegedFileView>) {
	return (await privilegedFileView(...args)).text;
}

/** Like `privilegedFile`, plus the structured view a result card renders. */
export async function privilegedFileView(
	action: "read" | "write" | "edit",
	path: string,
	input: { content?: string; offset?: number; limit?: number; edits?: unknown },
	run: PrivilegedRunner,
	signal?: AbortSignal,
	key = path,
): Promise<{ text: string; view: FileView }> {
	if (!path || path.includes("\0"))
		throw new Error("path must be a nonempty string without NUL bytes");
	await initHashline();
	const p = quote(path);
	let prior: Buffer | undefined;
	const execute = async (command: string, data?: string) => {
		signal?.throwIfAborted();
		const result = await run(command, data);
		if (result.code !== 0)
			throw new Error(result.stderr.trim() || `Privileged file operation failed (${result.code})`);
		return result.stdout;
	};
	const read = async (): Promise<Buffer | undefined> => {
		const output = await execute(
			`set -eu; p=${p}; if [ -L "$p" ] || { [ -e "$p" ] && [ ! -f "$p" ]; }; then echo 'Not a regular file (symlinks are not supported)' >&2; exit 1; fi; if [ ! -e "$p" ]; then printf MISSING; else size=$(wc -c < "$p"); if [ "$size" -gt ${MAX_FILE_BYTES} ]; then echo 'File exceeds 50MB' >&2; exit 1; fi; printf 'FILE\\n'; base64 < "$p"; fi`,
		);
		if (output === "MISSING") return undefined;
		if (!output.startsWith("FILE\n")) throw new Error("Invalid privileged file response");
		const encoded = output.slice(5).replace(/\s/g, "");
		if (!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(encoded))
			throw new Error("Invalid privileged file bytes");
		return Buffer.from(encoded, "base64");
	};
	if (action === "read") {
		const bytes = await read();
		if (!bytes) throw new Error("File not found");
		const data = readText(bytes, input.offset, input.limit);
		return {
			text: [data.modelContent, data.notice].filter(Boolean).join("\n\n"),
			view: {
				action,
				path,
				content: data.content,
				offset: data.offset,
				lineCount: data.lineCount,
			},
		};
	}
	const files: EditOperations & WriteOperations = {
		access: async () => {},
		readFile: async () => {
			const bytes = await read();
			if (!bytes) throw new Error("File not found");
			prior = bytes;
			return bytes;
		},
		mkdir: async () => {
			/* The privileged write script creates the parent atomically with its file. */
		},
		writeFile: async (_, content) => {
			const bytes = Buffer.from(content);
			if (bytes.length > MAX_FILE_BYTES) throw new Error("File exceeds 50MB");
			// A write (unlike edit) has no earlier read. Snapshot it before staging the replacement.
			if (prior === undefined) prior = await read();
			const expected = prior ? digest(prior) : "MISSING";
			const dir = quote(dirname(path));
			await execute(
				`set -eu; p=${p}; d=${dir}; mkdir -p -- "$d"; if [ -L "$p" ] || { [ -e "$p" ] && [ ! -f "$p" ]; }; then echo 'Not a regular file (symlinks are not supported)' >&2; exit 1; fi; if [ ${quote(expected)} = MISSING ]; then [ ! -e "$p" ] || { echo 'File changed since read' >&2; exit 1; }; else [ -f "$p" ] || { echo 'File changed since read' >&2; exit 1; }; if command -v sha256sum >/dev/null 2>&1; then current=$(sha256sum < "$p"); else current=$(shasum -a 256 < "$p"); fi; [ "\${current%% *}" = ${quote(expected)} ] || { echo 'File changed since read' >&2; exit 1; }; fi; tmp=$(mktemp "$d/.pix-XXXXXXXXXX"); trap 'rm -f -- "$tmp"' EXIT; if [ -f "$p" ]; then cp -p -- "$p" "$tmp"; else chmod 644 "$tmp"; fi; base64 -d > "$tmp"; mv -f -- "$tmp" "$p"`,
				bytes.toString("base64"),
			);
		},
	};
	if (action === "write") {
		await writeText(path, input.content ?? "", files, signal, key);
		return {
			text: `Successfully wrote to ${path}`,
			view: { action, path, content: input.content ?? "" },
		};
	}
	const applied = await editText(path, { path, edits: input.edits }, files, signal, key);
	return {
		text: `Edited ${path}: ${applied.ops.length} operations.\nCurrent anchors:\n${applied.fresh}`,
		view: { action, path, ops: applied.ops },
	};
}
