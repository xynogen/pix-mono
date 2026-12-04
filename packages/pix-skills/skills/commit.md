---
name: commit
description: Split, write, and maintain Conventional Commits 1.0.0 commits. Use only on explicit request — "commit this", "make a commit", "split these changes", "amend/squash the history".
disable-model-invocation: true
---
# Commit

Invocation is permission: commit without asking again. Never commit secrets, binaries, debug logs, unrelated edits, or attribution trailers.

## State (live at load time)

!`git status -sb`

!`git diff --cached`

!`git diff`

## Steps

1. **Inspect** — Read the state above. Re-run git only after staging or `.gitignore` edits.
   - Untracked/generated files: add clear ignore candidates (build dirs, caches, logs, temp, editor/OS junk, local env) to `.gitignore`. If unsure whether to ignore or commit, ask first.
   - Secret in an untracked or ignored file (e.g. `.env`) → never stage it, ignore it, commit the rest, and name the file and key name (never the value) in your final message so the user can rotate it if it was ever exposed.
   - Secret, binary, debug print, or unrelated edit in a tracked or staged diff → stop, commit nothing, and report it with `file:line`.
   - Before staging, bump every changed publishable package whose version is already on npm (`feat` → minor, `fix`/`perf` → patch; minor/major need user approval). An unpublished bump needs no second bump. Update dependent package ranges, aggregator pins, and the lockfile in the same commit; run the repo's required checks after the bumps.
2. **Group** — One commit per logical change, clustered by module and function. Never mix `feat` with an unrelated `fix`. Stage with `git add <paths>` (`-p` for partial hunks).
3. **Compose** — Conventional Commits 1.0.0: `<type>[(<scope>)][!]: <description>`, then an optional body and footers.
   - Structure: description, one blank line, body paragraphs, one blank line, footers. Leave out every part that carries no information.
   - type: `feat` new capability (MINOR) · `fix` bug fix (PATCH) · `refactor` no behavior change · `perf` speed/memory · `docs` documentation · `test` tests only · `build` build system/deps · `ci` CI/CD config · `style` formatting only · `chore` tooling/misc · `revert` undo a commit. Other nouns are allowed; they carry no SemVer meaning.
   - scope: optional noun for the codebase section, lowercase, in parentheses. description: imperative, no trailing period.
   - Breaking change (MAJOR): `!` immediately before the colon, e.g. `feat(api)!: drop v1 routes`, and/or a `BREAKING CHANGE: <what breaks and how to migrate>` footer. With `!`, the footer may be omitted and the description states the break. The token is uppercase `BREAKING CHANGE`; `BREAKING-CHANGE` is its synonym.
   - Footer: `Token: value` or `Token #123`, token using `-` for spaces, one blank line after the body. Add one only for real information (breaking change, issue reference). No attribution trailers: no `Co-Authored-By`, no `Signed-off-by`.
   - Keep one case style per commit; only `BREAKING CHANGE` must be uppercase.
   - Example: `fix(parser): handle empty frame without panic`
4. **Commit with hooks on** — Let hooks run lint, format, typecheck, and tests. Do not repeat them by hand. If hooks miss required checks, follow repo instructions.
   - Hook fails → stop, report, fix in-scope issues, re-stage, retry. Never use `--no-verify` or disable hooks.
   - New hook setup: use `git rev-parse --git-path hooks`. No tracked hook folder, no `core.hooksPath`. Never overwrite existing hooks. Keep a repo's custom setup; migrate only on request.
5. **Maintain** (only when asked) — Squash, amend, or reorder; drop WIP commits. Never rewrite pushed history without explicit confirmation.
6. **Push** — After success, ask whether to push. Never push unprompted. Push the current branch only on a "yes", then report the result.

Author is the user's git identity only. No `Co-Authored-By` or `Signed-off-by`.
