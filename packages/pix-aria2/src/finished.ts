/**
 * Report each download that ends. `tellActive` drops a finished or failed download,
 * so ask aria2 about every unreported gid that is no longer running.
 */

import { type DlStatus, downloadName } from "./format.ts";

export type EndStatus = DlStatus & { seeder?: string; followedBy?: string[] };

export async function reportFinished(
	unreported: Set<string>,
	active: readonly EndStatus[],
	tellStatus: (gid: string) => Promise<EndStatus>,
	notify: (message: string, type: "info" | "error") => void,
): Promise<void> {
	for (const gid of unreported) {
		let status = active.find((s) => s.gid === gid);
		try {
			status ??= await tellStatus(gid);
		} catch {
			continue; // daemon hiccup; try again next tick
		}
		const state = status.status;
		if (state === "waiting" || (state === "active" && status.seeder !== "true")) continue;
		// A second tick can overlap this one; only the one that removes the gid reports.
		// A paused or removed download is dropped here; `resume` watches it again.
		if (!unreported.delete(gid)) continue;
		// A magnet or .torrent link ends by starting the real download.
		if (status.followedBy?.length) {
			for (const next of status.followedBy) unreported.add(next);
		} else if (state === "error") {
			const why = status.errorMessage ? ` — ${status.errorMessage}` : "";
			notify(`Download failed: ${downloadName(status)}${why}`, "error");
		} else if (state === "complete" || state === "active") {
			notify(`Download finished: ${downloadName(status)}`, "info");
		}
	}
}
