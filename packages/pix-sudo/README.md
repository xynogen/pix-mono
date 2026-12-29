<p align="center">
  <img src="https://raw.githubusercontent.com/xynogen/pix-mono/main/.github/assets/pix-logo.svg" alt="Pix" width="152" height="80">
</p>

# pix-sudo

Pi tool — `sudo_run` with interactive PAM password prompt.

## What it does

Registers the `sudo_run` tool — run shell commands (or `read`/`write`/`edit` root-owned local files) as root behind a permission dialog (the shared overlay from `@xynogen/pix-pretty`). Each call needs Allow/Deny, with a 60-second auto-deny timeout in the terminal (RPC clients have no timeout). Only `/yolo` and `/nuclear` can skip it (see below).

**Approval flow** — depends on whether a password is needed:

- **No password needed** (valid PAM ticket per `sudo -n true`, or a password still held in memory) → confirm-only dialog (Allow/Deny, "sudo session active").
- **Otherwise** → two stages: Allow/Deny, then a masked password input (`●` per char).

The password goes to `sudo` via stdin and is never written to disk. `sudo_run` keeps the last accepted password in memory for 30 minutes after its last use (`/new` or a rejected password drops it), because each run cannot reuse sudo's own ticket. A remembered password skips only the typing, not the Allow/Deny.

Output is truncated to 50 KB / 2000 lines. Without a UI (JSON/print mode) the tool is blocked immediately.

In RPC mode (ACP clients, Paseo) the Allow/Deny dialog and the password use the client's own prompts, with no timeout. The password is **not masked**: the client shows it and can log it. This also applies to `pix-ssh` and `pix-env` prompts. A client with no text input (for example `pi-acp`) cannot send a password, so the call fails; run Pi in a terminal there.

**Away notifications** — while the dialog is open, `sudo_run` holds the shared agent-state coordinator `blocked` (via `withAgentBlock` from [`@xynogen/pix-runtime`](https://www.npmjs.com/package/@xynogen/pix-runtime)). If [`@xynogen/pix-notify`](https://www.npmjs.com/package/@xynogen/pix-notify) is installed, it plays a sound (or a herdr notification inside a herdr pane) when a root command waits on approval.

**Unattended modes** (pix-gate):

- `/afk` — denies `sudo_run` immediately.
- `/yolo` — auto-approves only when no password is needed (a password can't be auto-typed, so a first uncached root command still prompts). Only the Allow/Deny is skipped; nothing else changes.
- `/nuclear` — same as `/yolo`, and the dialog adds "Allow — root this session", which also keeps the password with no expiry until `/nuclear` is off or `/new`.

**Collapse** — completed calls collapse after the Pix delay into a row like `✓ sudo · exit 0 · 18 lines · apt install ripgrep` (`✗` when denied, timed out, or failed). Before that, long output shows a preview whose last rows fade out, followed by `… N more lines (ctrl+o to expand)`. Expanding restores full stdout/stderr without restarting the timer. Configure via `collapse.delaySec` and `collapse.tools.sudo` in `~/.pi/agent/pix.json`. Approval and password overlays never collapse; passwords never appear in result metadata or render state.

## Install

```bash
pi install npm:@xynogen/pix-sudo
```

> Standalone and opt-in. [`@xynogen/pix-core`](https://www.npmjs.com/package/@xynogen/pix-core) does not bundle it. Root execution is a privileged capability.

## Full distro

This package is part of [Pix](https://github.com/xynogen/pix-mono). The installer sets up Pi and the full distro. See [Install](https://github.com/xynogen/pix-mono#install) for the notes for each OS.

```bash
# Linux / macOS
curl -fsSL https://raw.githubusercontent.com/xynogen/pix-mono/main/scripts/install.sh | sh
```

```powershell
# Windows
irm https://raw.githubusercontent.com/xynogen/pix-mono/main/scripts/install.ps1 | iex
```

## License

MIT
