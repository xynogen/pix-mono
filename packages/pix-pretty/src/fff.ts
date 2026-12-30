import { join } from "node:path";
import { cacheDir } from "@xynogen/pix-runtime/paths";

import type { FffBackedFinder, OptionalFffModule } from "./types.ts";

export interface FffState {
	module: OptionalFffModule | null;
	finder: FffBackedFinder | null;
	partialIndex: boolean;
	dbDir: string | null;
}

export const fffState: FffState = {
	module: null,
	finder: null,
	partialIndex: false,
	dbDir: null,
};

export const FFF_SCAN_TIMEOUT = 15_000;

/**
 * FFF state lives under the Pi cache dir, not the agent dir. Override with
 * PRETTY_FFF_DIR; otherwise `cacheDir()/fff` (~/.cache/pi/fff, or
 * $XDG_CACHE_HOME/pi/fff). Uses `os.homedir()` semantics — `HOME` is unset in
 * a Windows Pi process, which used to put the index inside the project.
 */
export function getPiPrettyFffDir(): string {
	const override = process.env.PRETTY_FFF_DIR?.trim();
	if (override) return override;
	return join(cacheDir(), "fff");
}

/** A finder still scanning. Kept out of `fffState` so grep/find never read a half-built index. */
let scanning: FffBackedFinder | null = null;

/** Resolves null when unavailable, or when `fffDestroy` ran during the scan. */
export async function fffEnsureFinder(cwd: string): Promise<FffBackedFinder | null> {
	if (fffState.finder && !fffState.finder.isDestroyed) return fffState.finder;
	if (!fffState.module || !fffState.dbDir) return null;

	const result = fffState.module.FileFinder.create({
		basePath: cwd,
		frecencyDbPath: join(fffState.dbDir, "frecency.mdb"),
		historyDbPath: join(fffState.dbDir, "history.mdb"),
		aiMode: true,
	});

	if (!result.ok) throw new Error(`FFF init failed: ${result.error}`);

	const finder = result.value;
	// A newer call replaces an unfinished scan; do not leak its native handle.
	if (scanning && !scanning.isDestroyed) scanning.destroy();
	scanning = finder;
	const scan = await finder.waitForScan(FFF_SCAN_TIMEOUT);
	if (scanning !== finder) return null;
	scanning = null;
	fffState.finder = finder;
	fffState.partialIndex = scan.ok && !scan.value;

	return finder;
}

export function fffDestroy(): void {
	for (const finder of [scanning, fffState.finder]) {
		if (finder && !finder.isDestroyed) finder.destroy();
	}
	scanning = null;
	fffState.finder = null;
	fffState.partialIndex = false;
}
