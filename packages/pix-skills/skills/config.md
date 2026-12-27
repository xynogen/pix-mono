---
name: config
description: Change Pix settings and MCP servers by editing their files. Use when the user wants to add, remove or disable an MCP server, or change a Pix setting (gate, compaction, optimizer, search, fetch, voice, notify, toolbox, extensions, binaries), mainly in RPC/ACP clients such as Paseo where `/pix` does not exist.
disable-model-invocation: true
---

# Pix config files

Read the file first, change only the asked keys, and keep the rest. Keep the JSON valid: a broken `pix.json` is left untouched and defaults apply.

## MCP servers

Files, later ones win:

1. `~/.config/mcp/mcp.json` (shared, all projects)
2. `<agentDir>/mcp.json` (Pi global, usually `~/.pi/agent/mcp.json`)
3. `<project>/.mcp.json`
4. `<project>/.pi/mcp.json`

```json
{
  "mcpServers": {
    "local-server": { "command": "npx", "args": ["-y", "some-mcp@latest"], "env": {} },
    "remote-server": { "url": "https://example.com/mcp", "headers": {} }
  }
}
```

- Disable a server with `"enabled": false`. Also per server: `description`, `timeout` (seconds), `cwd`.
- Never write a secret value. Ask the user which environment variable holds it.
- OAuth server: use the `mcp` tool with `action: "auth-start"`, then `"auth-complete"`.

## `<agentDir>/pix.json`

Keep `"$version": 1`. Each section is optional; an invalid value falls back to its default.

| Section | Keys (default) |
|---|---|
| `gate` | `guardrails` on\|off (on), `autoApprove` regex list, `extraRules` `[{pattern, flags, severity: risky\|dangerous\|critical, reason}]`, `passwordInput` desktop\|client (desktop; client is unmasked) |
| `compaction` | `triggerPercent` 0-100 (60, 0 = off), `minimumTokens` (100000), `maskKeep` (10), `maskMinTokens` (5000) |
| `optimizer` | `caveman` off\|lite\|full\|ultra\|micro, `ponytail` and `ste` off\|lite\|full\|ultra, `rtk` off\|on (on) |
| `search`, `fetch` | `provider` (auto), `nineRouterModel` (exa) |
| `voice` | `sttProvider`, `ttsProvider`, `sttNineRouterModel`, `ttsNineRouterModel`, `ttsPlay`, `sttDevice`, `sttLanguage`, `sttShortcut`, `sttCleanup` |
| `notify` | `enabled` (true), `sound` (auto) |
| `toolbox` | `disabledTools`, `loadedTools`, `enabledTools` (name lists) |
| `extensions` | `disabled`: package names that `pix-core` does not load |
| `io` | `timeoutSec` (30) |
| `edit` | `rejectNewSyntaxErrors` (false) |
| `collapse` | `enabled` (true), `delaySec` (10), `tools` `{name: bool}` |
| `pretty` | `icons` nerd\|unicode\|ascii and other terminal display keys; no effect in RPC clients |

`gate` protects the user. Confirm with the user before you set `guardrails: "off"` or add `autoApprove` patterns.

## `<agentDir>/binary.json`

`{ "$version": 1, "rg": "/exact/path/rg" }`. A missing key means automatic lookup.

## Apply

Tell the user to start a new session: these files are read at session start.
