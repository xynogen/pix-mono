/**
 * Write CHANGELOG.md from the release tags and conventional commits.
 *
 *   bun scripts/changelog.ts [title-for-unreleased-commits]
 *
 * The file is generated as a whole, so fix a wrong entry in the script, not in the file.
 */

const SECTIONS = ["Breaking changes", "Features", "Fixes"] as const;
type Section = (typeof SECTIONS)[number];

/** `%h`, `%s`, `%b` separated by US, one record per RS. */
const FORMAT = "%h%x1f%s%x1f%b%x1e";

/** The release notes for one `git log` output, or "" when nothing is user-facing. */
export function releaseNotes(title: string, log: string): string {
	const found: Record<Section, string[]> = { "Breaking changes": [], Features: [], Fixes: [] };
	for (const record of log.split("\x1e")) {
		const [hash = "", subject = "", body = ""] = record.trim().split("\x1f");
		const match = /^(\w+)(?:\(([^)]*)\))?(!)?: (.+)$/.exec(subject);
		if (!match) continue;
		const [, type, scope, bang, text] = match;
		const note = /BREAKING CHANGE: ([\s\S]+?)(?:\n\n|$)/.exec(body)?.[1];
		const section: Section | undefined =
			bang || note
				? "Breaking changes"
				: type === "feat"
					? "Features"
					: type === "fix" || type === "perf"
						? "Fixes"
						: undefined;
		if (!section) continue;
		const detail = note ? ` ${note.replace(/\s+/g, " ").trim()}` : "";
		found[section].push(`- ${scope ? `**${scope}:** ` : ""}${text} (${hash})${detail}`);
	}
	const parts = SECTIONS.filter((name) => found[name].length).map(
		(name) => `### ${name}\n\n${found[name].join("\n")}`,
	);
	return parts.length ? `## ${title}\n\n${parts.join("\n\n")}\n` : "";
}

function git(...args: string[]): string {
	const run = Bun.spawnSync(["git", ...args]);
	if (!run.success) throw new Error(`git ${args[0]} failed: ${run.stderr.toString()}`);
	return run.stdout.toString();
}

// Commit subjects are free text, so the file is exempt from the Markdown line rules.
const HEADER = "<!-- markdownlint-disable MD013 MD024 MD033 -->\n\n# Changelog\n";

if (import.meta.main) {
	const tags = git("tag", "--list", "release-*", "--sort=creatordate").split("\n").filter(Boolean);
	const releases = tags.map((tag, i) => {
		const range = i ? `${tags[i - 1]}..${tag}` : tag;
		return releaseNotes(tag, git("log", `--format=${FORMAT}`, range));
	});
	const head = git("log", `--format=${FORMAT}`, `${tags.at(-1)}..HEAD`);
	releases.push(releaseNotes(process.argv[2] ?? "Unreleased", head));
	const notes = releases.reverse().filter(Boolean).join("\n");
	await Bun.write("CHANGELOG.md", `${HEADER}\n${notes}`);
}
