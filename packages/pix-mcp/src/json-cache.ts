/** json-cache.ts — versioned `{ version, <key>: record }` JSON cache files. */

import { dirname } from "node:path";
import { writeFileAtomicSync } from "@xynogen/pix-runtime/atomic-write";
import { existsSync, mkdirSync, readFileSync } from "@xynogen/pix-runtime/fs";

type Records = Record<string, unknown>;

/** The parsed file, or null when it is missing, corrupt or another version. */
export function loadVersionedCache<T>(path: string, version: number, key: keyof T): T | null {
	if (!existsSync(path)) return null;
	try {
		const raw = JSON.parse(readFileSync(path, "utf-8"));
		if (!raw || typeof raw !== "object") return null;
		if (raw.version !== version) return null;
		if (!raw[key] || typeof raw[key] !== "object") return null;
		return raw as T;
	} catch {
		return null;
	}
}

/** Merge `records` over the ones on disk and replace the file atomically. */
export function saveVersionedCache(
	path: string,
	version: number,
	key: string,
	records: Records,
): void {
	mkdirSync(dirname(path), { recursive: true });
	const existing = loadVersionedCache<Record<string, Records>>(path, version, key);
	const merged = { version, [key]: { ...existing?.[key], ...records } };
	writeFileAtomicSync(path, JSON.stringify(merged, null, 2));
}
