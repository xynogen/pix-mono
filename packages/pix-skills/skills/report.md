---
name: report
description: Writes an evidence-based chat report with a clear verdict, numbered findings, checks, and next steps. Uses Pix display directives and compact Markdown tables when they make the report easier to scan. Use when the user asks for a "report", "laporan", "status report", or "write up what we did".
disable-model-invocation: true
---
# Report

Lead with the verdict. Give the reader enough evidence to decide what to do next.

## Build the report

1. **Verdict:** Use `DONE`, `READY`, `READY WITH FIXES`, or `BLOCKED`. Say why in one sentence. Add a status color for a substantial report, not an emoji.
2. **Scope:** Name the commits, packages, or files you checked. Collect evidence from the conversation, code, and command output. Re-run a check if its result may be stale.
3. **Findings:** Sort by severity, then impact. Number each finding so the user can ask for `detail #N`. Include the symptom, `file:line` (or command or test), cause, impact, and concrete fix. Mark inferences `(likely)` and unchecked claims `(unverified)`. If there are no findings, say so.
4. **Checks and gaps:** Give the command and result for each check. Keep failures, exact errors, and unverified areas visible. Say why each check was skipped or not run.
5. **Next:** List the actions in order, with the file or package each affects. Omit this section if no action is needed.

## Choose the simplest layout

- Use plain Markdown for a short status. Do not add visuals just to fill the format. Use text labels, not status emoji; color must never carry the meaning alone.
- Use a short Markdown table for three or more checks with the same fields. Use a list if commands or errors would make the table wide. Keep finding explanations out of table cells.
- Use `:red[HIGH]`, `:yellow[MED]`, and `:blue[LOW]` for finding severity. Keep the number, symptom, evidence, and fix visible.
- Use `::card` for two to four verified headline totals if they help the reader decide. Do not repeat those totals in a table or chart.
- Use `::bar` to compare one measured value across three or more groups, `::stacked` to show parts of one whole, or `:spark` for a short trend. Include the unit and use verified values only. Choose one view per dataset.
- Use `:badge` for a short tag that helps identify a phase or category. Skip it if the heading or status label already says the same thing.
- Use `::fold[Label]` and a closing `::fold` for long logs, traces, or additional evidence. If there are more than eight findings, show the most important ones in full and summarize the rest by number. Do not hide blockers in a fold.
- Use a short Mermaid diagram when it explains a verified flow or cause chain better than text. Follow it with the one point the reader should take away.

Write in the user's language. Keep identifiers, paths, versions, errors, and counts exact. If the user asks for `detail #N`, expand only that finding.

## Example

```markdown
**Verdict:** :red[BLOCKED] — retries can create duplicate receipts.

**Scope:** Receipt writes and the retry path.

1. :red[HIGH] Retrying a request creates a second receipt
   - Where: `receipts.ts:42`
   - Cause: The write ignores the request ID.
   - Impact: Customers may receive two receipts for one payment.
   - Fix: Store the request ID and enforce its uniqueness.

| Check | Result |
|---|---|
| `bun test --isolate tests/receipts.test.ts` | :red[fail] |
| `bun run lint` | :green[pass] |
| `bun run typecheck` | :green[pass] |

**Not checked:** Staging retries (no access).

**Next:** Fix the write in `receipts.ts` and rerun the retry test.
```
