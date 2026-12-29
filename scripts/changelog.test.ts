import { expect, test } from "bun:test";
import { releaseNotes } from "./changelog.ts";

const commit = (subject: string, body = "") => `abc123\x1f${subject}\x1f${body}\x1e`;

test("groups user-facing commits and keeps the breaking note", () => {
	const notes = releaseNotes(
		"release-x",
		commit("fix(a): one") +
			commit("feat(env)!: two", "BREAKING CHANGE: use\nKEY.\n\nmore") +
			commit("feat: three") +
			commit("chore: hidden"),
	);
	expect(notes).toBe(
		"## release-x\n\n### Breaking changes\n\n- **env:** two (abc123) use KEY.\n\n" +
			"### Features\n\n- three (abc123)\n\n### Fixes\n\n- **a:** one (abc123)\n",
	);
});

test("skips a release with nothing user-facing", () => {
	expect(releaseNotes("release-x", commit("chore: bump"))).toBe("");
});
