import { expect, test } from "bun:test";
import { type EndStatus, reportFinished } from "../src/finished.ts";

const dl = (gid: string, status: string, extra: object = {}) =>
	({ gid, status, files: [{ path: `/tmp/${gid}.bin` }], ...extra }) as EndStatus;

test("each finished or failed download is reported once", async () => {
	const stopped: Record<string, EndStatus> = {
		done: dl("done", "complete"),
		bad: dl("bad", "error", { errorMessage: "404" }),
		queued: dl("queued", "waiting"),
		paused: dl("paused", "paused"),
		gone: dl("gone", "removed"),
		meta: dl("meta", "complete", { followedBy: ["real"] }),
		real: dl("real", "waiting"),
	};
	const unreported = new Set(["running", "seeding", ...Object.keys(stopped)]);
	const seen: string[] = [];
	const run = () =>
		reportFinished(
			unreported,
			[dl("running", "active"), dl("seeding", "active", { seeder: "true" })],
			async (gid) => stopped[gid] as EndStatus,
			(message, type) => seen.push(`${type}:${message}`),
		);
	await Promise.all([run(), run()]);
	expect(seen.sort()).toEqual([
		"error:Download failed: bad.bin — 404",
		"info:Download finished: done.bin",
		"info:Download finished: seeding.bin",
	]);
	expect([...unreported].sort()).toEqual(["queued", "real", "running"]);
});
