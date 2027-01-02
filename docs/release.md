<!-- markdownlint-disable MD013 MD040 MD060 -->

# pix-mono — CI / CD and Publish Runbook

Moved out of `AGENTS.md`. Read it before you tag, publish, or change CI.

## 12. CI / CD

The **Main** workflow (`main.yml`) runs on PRs to `main`, not on the push after a merge: the `main` ruleset requires an up-to-date, green PR, so the merged files are the tested files. `workflow_dispatch` runs it by hand. The Linux job runs `shellcheck scripts/*.sh`, then `bun run static-analysis` (biome ci → tsc → deps → package smoke → audit), the SAST scan (`scripts/sast.sh`), then one test run with coverage (`scripts/coverage-ratchet.ts`: fails on a failing test or a coverage drop). A second job runs `bun run test` on `windows-latest`.

**CD** starts on a release tag push (`release-YYYYMMDD-HHMM`), never on a direct branch push.

```bash
# Bump version(s), commit to dev, merge a green PR into main, then on the merge commit:
TAG="release-$(date +%Y%m%d-%H%M)" && git tag "$TAG" && git push origin "$TAG"
```

The Publish workflow triggers **on the tag push itself** (`on: push: tags: release-[0-9]*`). Its first step polls the Actions API and **requires a green Main run on the tagged code** before it publishes: the run on the merged PR's head when its files are identical to the tagged commit, else a run on the tagged commit. It does not re-run the suite. A tag pushed while Main still runs waits (up to ~10 min) instead of failing. A failed/cancelled Main run aborts the publish. It then checks each `name@version` against npm and publishes only new versions (idempotent, OIDC trusted publishing, no NPM_TOKEN). Dry-run locally: `bun run publish:dry`.

Because the tag is the trigger, there is **no tag-push race** and no manual dispatch. `workflow_dispatch` stays only as a break-glass fallback that publishes from the `main` tip (still gated the same way). After a release, fast-forward `dev` to `main` (`git push origin origin/main:dev`), or the next PR is out of date.

### 12.1 Agent runbook — "publish"

"publish" (alone) means: run this exact sequence. Do not ask again which packages.

1. **Approve once, up front** — inspect the release scope, then use `ask_user` once. The approval prompt must show:
   - current branch and target commit SHA;
   - dirty files and proposed commit message, or state that no commit is needed;
   - commits included since the previous release tag;
   - exact package/version list planned for npm;
   - target release tag (`release-YYYYMMDD-HHMM`);
   - remote effects: commit push if needed, PR into `main` and its merge, tag push, Publish workflow trigger, and npm publication.

   Approval covers the complete listed release. Do not ask again unless the target commit, tag, or package/version list changes after approval.
2. **Gate** — `bun run check && bun run typecheck && bun run test`. Red → STOP.
3. **Confirm bumps** — changed packages must have a version ahead of npm. `scripts/check-versions.ts` fails the publish on a changed package without a bump.
   Then write the notes: `bun scripts/changelog.ts release-YYYYMMDD-HHMM` with the planned tag, and commit `CHANGELOG.md` before the push.
4. **Dry-run** — `bun run publish:dry`. Note the exact `name@version` list. If it differs from the approved list, STOP and request new approval.
5. **PR + merge** — push to `dev`, open a PR into `main`, and wait with `gh pr checks <pr> --watch`. Red → STOP. Green → `gh pr merge <pr> --merge`.
6. **Tag + push** — create and push the release tag without another approval. This triggers the Publish workflow directly. The Publish job confirms Main is green on the tagged commit, then publishes.
7. **Verify GitHub Actions** — find the Publish run (`gh run list --workflow Publish --limit 1`) and `gh run watch <run-id> --exit-status`. Confirm its log reports every expected `name@version` as published and ends with `0 failed`. Report the Publish workflow URL and exact published versions. Red → STOP and report the failing step/log. Never claim the release succeeded from the tag push alone. If the tag push fails to trigger Publish, the fallback is `gh workflow run Publish --ref main`.

