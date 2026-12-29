<p align="center">
  <img src="https://raw.githubusercontent.com/xynogen/pix-mono/main/.github/assets/pix-logo.svg" alt="Pix" width="152" height="80">
</p>

# pix-ssh

Pi tool — `ssh_run`: run a command through a remote host's configured SSH shell, optionally through POSIX `sudo`.

> [!IMPORTANT]
> Basic Windows `cmd`, Windows PowerShell, and `pwsh` commands may work through the configured SSH shell, but support is best-effort. Shell selection, complex quoting, PowerShell error/stream/encoding semantics, interactive prompts, and Windows administrator/UAC elevation are not covered. The agent should back away when correctness depends on those limits. `sudo: true` supports POSIX `sudo` only.

## What it does

Registers the `ssh_run` tool — run a command through the configured SSH shell on a remote machine, behind the same permission dialog pix-sudo uses (shared overlay from `@xynogen/pix-pretty`).

- **Every call** → Allow / Deny approval ("Allow — host this session" is offered only for non-privileged `command` calls), 60-second auto-deny timeout in the terminal (RPC clients such as Paseo have no timeout, and show the password as you type it). Plain Allow covers that one call only.
- **Non-privileged calls** → auto-approve only after "Allow — host this session" on that host (`command` only, until `/new`), in YOLO mode when no password is missing, or for `upload`/`download` in AFK mode when the login password is not missing; a session or transfer auto-approval emits a notification. "Allow — host this session" never covers a privileged call; only YOLO and nuclear mode skip the dialog for one, and only when no password is missing.

Output is truncated to 50 KB / 2000 lines. A cut preview fades its last rows and ends with `… N more lines (ctrl+o to expand)`. Without a UI (JSON or print mode) the tool is blocked immediately, except `action: "info"`. RPC mode has a UI, so the approval dialogs work there.

**Parameters:** `action` (required: `"command"` · `"upload"` · `"download"` · `"read"` · `"write"` · `"edit"` · `"info"`), `host` as `[user@]host[:port]` (e.g. `deploy@10.0.0.5:2222`), `command`, `source`/`destination`/`recursive` (upload, download), `path` (read, write, edit), `offset`/`limit` (read), `content` (write), `edits` (edit), optional `sudo` (run through POSIX `sudo` as root; not for upload, download, or info), optional `fresh` (re-authenticate), optional `reason`.

### `action: "info"` — SSH config, no connection

Lets the agent discover hosts without reading `~/.ssh/config` itself. Read-only: no connection, no approval dialog, no password.

- **No `host`** → lists configured host aliases from `~/.ssh/config` and every file it pulls in via `Include` (glob + relative paths resolved OpenSSH-style, cycle-guarded). Wildcard-only patterns (`Host *`) are skipped. Each row shows `alias → user@hostname:port` plus `via <ProxyJump>` when set.
- **With `host`** → runs `ssh -G <host>` and reports the effective `HostName`/`User`/`Port`/`ProxyJump`/`IdentityFile` for that target (alias resolution, `Match`, and `Include` all handled by OpenSSH). No packets are sent to the remote.

### Authentication

- **SSH login** — tries key/agent/existing-master auth first via a `BatchMode=yes` probe. If that succeeds, no login password is needed. If it fails, a masked overlay (`●` per character) collects the login password, fed to `sshpass -e` through the child's `SSHPASS` env var, never as an argv (no `ps` leak) and never written to disk.
- **Remote sudo** (`sudo: true`) — when the SSH connection is passwordless, `ssh_run` first probes `sudo -n true`; if the remote sudoers is `NOPASSWD` the overlay shows a plain Allow/Deny with no sudo prompt. Otherwise a separate masked prompt collects the remote sudo password, piped to the remote `sudo -S -p ''` on stdin, so it travels inside the encrypted SSH channel, not as an argv.

Both passwords are cached in memory per host for the session (keyed by `user@host:port`), never persisted. A wrong login password drops the login cache; a wrong sudo password drops the sudo cache, so the next call re-prompts.

### Connection reuse

OpenSSH ControlMaster multiplexing keeps one authenticated connection per host alive for a short `ControlPersist` window, so repeat `ssh_run` calls to the same host skip re-auth. Host-key policy is `accept-new` and `ConnectTimeout` is 10s.

While the approval dialog is open, `ssh_run` holds the shared agent-state coordinator in `blocked` (via `withAgentBlock` from [`@xynogen/pix-runtime`](https://www.npmjs.com/package/@xynogen/pix-runtime)), so [`@xynogen/pix-notify`](https://www.npmjs.com/package/@xynogen/pix-notify), when installed, alerts an away user that a command is waiting on approval. `/afk` (pix-gate) denies `command`, `read`, `write`, and `edit` immediately; `upload` and `download` follow the transfer policy (auto-approved, or denied when the login password is missing); `/yolo` auto-approves it only when no password is missing (a password prompt can't be auto-typed).

Completed calls collapse after the configured Pix delay into a status row such as `✓ ssh deploy@10.0.0.5 · exit 0 · key auth · reused connection · 12 lines · apt update`. Configure the delay with `collapse.delaySec` and the per-tool toggle with `collapse.tools.ssh` in `~/.pi/agent/pix.json`. Overlays are never collapsed, and passwords are never included in result metadata or render state.

## Requirements

- `ssh` (OpenSSH) on the local machine.
- `sshpass` on the local machine — only needed for password-based SSH login. Key-based auth works without it.

## Install

```bash
pi install npm:@xynogen/pix-ssh
```

> Standalone and opt-in. [`@xynogen/pix-core`](https://www.npmjs.com/package/@xynogen/pix-core) does not bundle it. Remote execution over SSH is a networked, privileged capability.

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

MIT. See [LICENSE](LICENSE).
