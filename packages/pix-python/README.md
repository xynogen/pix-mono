<p align="center">
  <img src="https://raw.githubusercontent.com/xynogen/pix-mono/main/.github/assets/pix-logo.svg" alt="Pix" width="152" height="80">
</p>

# pix-python

Pi tool — `python_run`: run a local Python snippet with a visible intent and code.

## What it does

Models often push Python through `bash` (`python3 -c "…"`, `python3 - <<EOF`). That breaks on shell quoting and indentation, and the transcript shows a wall of shell. `python_run` is a cleaner front door for the same thing.

- **Parameters:** `intent` (short why, required), `code`, optional `python`, and optional `packages` (pip-installed into the managed venv `.pi/pix-python/venv`).
- **Not a sandbox:** the code runs as you, in the session cwd, with full file and network access.
- **Interpreter (`python`, optional):**
  - omitted → the managed venv when it exists, else `python3` from `binary.json` (key `python3`), else PATH. An activated venv works when Pi was started inside it.
  - a venv or conda folder: `.venv`, `venv`, `~/envs/ml` → its `bin/python3` (`Scripts\python.exe` on Windows).
  - an interpreter file: `.venv/bin/python`, `/usr/bin/python3.12`.
  - a name on PATH: `python3.12`, `pypy3`.
  - Relative paths resolve against the session cwd. A missing path fails before the script runs.
- **Indentation repair before running:** CRLF → LF, markdown fences dropped, leading tabs → 4 spaces, the indent shared by all lines removed. Line numbers in tracebacks stay correct. The script goes in on stdin, so there is no shell quoting.
- **No approval prompt:** the tool itself runs the script (and any `packages` pip install) immediately. It has no Allow/Deny dialog and no `/afk` denial of its own.
- **Path checks** need [`@xynogen/pix-gate`](https://www.npmjs.com/package/@xynogen/pix-gate). A Python audit hook asks it before the script opens, lists, changes or deletes a path; a denial raises `PermissionError` in the script. Its path rules then apply: a protected path opens a prompt (denied without a UI), `/afk` denies `dangerous` and higher rules and approves lower ones, `/yolo` approves (a rule that redirects to a dedicated tool still denies), and `/nuclear` skips the checks. Subprocesses, native code and the pip install are not checked. Without pix-gate nothing is checked.
- **Card:** `python <intent>` with the highlighted code, then the output in the standard result frame. Completed calls collapse to `✓ python · 3 lines · 120ms · <intent>` (`collapse.tools.python_run` in `~/.pi/agent/pix.json`).
- Output keeps the tail (tracebacks end there), capped at Pi's default line/byte limits. A cut card starts with `… N earlier lines (ctrl+o to expand)`.

When `pix-nudge` is active, a standalone `python -c` / `python - <<` in bash gets a hint toward `python_run` (first use, then every 5th). Piped `… | python -c` stays in bash.

## Install

```bash
pi install npm:@xynogen/pix-python
```

> Standalone and opt-in. [`@xynogen/pix-core`](https://www.npmjs.com/package/@xynogen/pix-core) does not bundle it, because it runs arbitrary local code.

## License

MIT
