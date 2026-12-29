import { expect, test } from "bun:test";
import { releaseNotes } from "./changelog.ts";

const commit = (subject: string, body = "") => `abc123\x1f${subject}\x1f${body}\x1e`;
const link = "([`abc123`](https://github.com/xynogen/pix-mono/commit/abc123))";

test("groups user-facing commits by package and keeps the breaking note", () => {
	const notes = releaseNotes(
		"Unreleased",
		commit("fix(a): one") +
			commit("feat(env)!: two", "BREAKING CHANGE: use\nKEY.\n\nmore") +
			commit("feat: three") +
			commit("feat(pix-b): four") +
			commit("chore: hidden"),
	);
	expect(notes).toBe(
		`## Unreleased\n\n### Breaking changes\n\n- **env** — Two ${link}\n  <br>use KEY.\n\n` +
			`### Features\n\n- **b** — Four ${link}\n- Three ${link}\n\n### Fixes\n\n- **a** — One ${link}\n`,
	);
});

test("heads a release tag with its date and a link", () => {
	expect(releaseNotes("release-20261201-0905", commit("fix: one"))).toStartWith(
		'## 1 Dec 2026 · 09:05\n\n<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20261201-0905">release-20261201-0905</a></sub>\n\n',
	);
});

test("skips a release with nothing user-facing", () => {
	expect(releaseNotes("release-x", commit("chore: bump"))).toBe("");
});
