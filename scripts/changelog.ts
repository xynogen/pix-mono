/**
 * Write CHANGELOG.md from the release tags and conventional commits.
 *
 *   bun scripts/changelog.ts [title-for-unreleased-commits]
 *
 * The file is generated as a whole, so fix a wrong entry in the script, not in the file.
 */

const SECTIONS = ["Breaking changes", "Features", "Fixes"] as const;
type Section = (typeof SECTIONS)[number];

const REPO = "https://github.com/xynogen/pix-mono";
const MONTHS = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ");

/** `%h`, `%s`, `%b` separated by US, one record per RS. */
const FORMAT = "%h%x1f%s%x1f%b%x1e";

/** A release tag reads as its date, with a link to the release below it. */
function heading(title: string): string {
	const tag = /^release-(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})$/.exec(title);
	if (!tag) return `## ${title}`;
	const [, year, month, day, hour, minute] = tag;
	const date = `${Number(day)} ${MONTHS[Number(month) - 1]} ${year}`;
	return `## ${date} · ${hour}:${minute}\n\n<sub><a href="${REPO}/releases/tag/${title}">${title}</a></sub>`;
}

/** The release notes for one `git log` output, or "" when nothing is user-facing. */
export function releaseNotes(title: string, log: string): string {
	const found: Record<Section, { scope: string; line: string }[]> = {
		"Breaking changes": [],
		Features: [],
		Fixes: [],
	};
	for (const record of log.split("\x1e")) {
		const [hash = "", subject = "", body = ""] = record.trim().split("\x1f");
		const match = /^(\w+)(?:\(([^)]*)\))?(!)?: (.+)$/.exec(subject);
		if (!match) continue;
		const [, type, rawScope = "", bang, text = ""] = match;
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
		// Commits name a package both ways; one name keeps its entries together.
		const scope = rawScope.replace(/^pix-/, "");
		// A leading identifier such as `resultCardRenderer` or `python_run` keeps its case.
		const summary = /^[a-z]+(?![\w])/.test(text)
			? text.charAt(0).toUpperCase() + text.slice(1)
			: text;
		const detail = note ? `\n  <br>${note.replace(/\s+/g, " ").trim()}` : "";
		found[section].push({
			scope,
			line: `- ${scope ? `**${scope}** — ` : ""}${summary} ([\`${hash}\`](${REPO}/commit/${hash}))${detail}`,
		});
	}
	const parts = SECTIONS.filter((name) => found[name].length).map((name) => {
		// By package, then the entries that span several of them (the sort is stable).
		const entries = found[name].sort(
			(a, b) => Number(!a.scope) - Number(!b.scope) || a.scope.localeCompare(b.scope),
		);
		return `### ${name}\n\n${entries.map((entry) => entry.line).join("\n")}`;
	});
	return parts.length ? `${heading(title)}\n\n${parts.join("\n\n")}\n` : "";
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
	const notes = releases.reverse().filter(Boolean).join("\n---\n\n");
	await Bun.write("CHANGELOG.md", `${HEADER}\n${notes}`);
}
