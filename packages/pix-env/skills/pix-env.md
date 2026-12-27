---
name: pix-env
description: How to use `read_env` and broker `.env` secrets — inspect keys without exposing values, reference `${KEY}` in any tool argument, and let approval resolve it at call time. Use before any command or request that needs a credential, or to add/update a key in a .env file.
disable-model-invocation: true
---
# read_env — .env inspection and brokered secrets

Values never enter the model's context. The model sees key names only and writes `${KEY}` (braces required) in any tool argument; the host resolves it on `tool_call` after an approval dialog. Bare `$KEY` is not resolved.

## Input

`{ "action": "info" | "read" | "add" | "edit" | "ask", "path": ".env", "names": ["API_KEY"], "name": "APP_PORT", "value": "8080" }`

| Action | Needs | Returns |
|---|---|---|
| `info` | optional `path` (file or directory) | names and types only |
| `read` | `names` | after approval, loads the values into the process environment; returns names only, never values |
| `add` | `path`, `name`, `value` | creates the key |
| `edit` | `path`, `name`, `value` | updates an existing key |
| `ask` | `path`, `name` | the user types the value in a password prompt (unmasked in RPC clients when `gate.passwordInput` is `client`); adds or edits the key. Use for secrets: the value never reaches you |

- `path` accepts `.env` or `.env.<suffix>`, including `.env.examples`. `info`/`read` also accept a directory and default to the configured files.
- `name` must match `^[A-Za-z_][A-Za-z0-9_]*$`. `value` is single-line text.

## Use `${KEY}`, never the value

Do not try to see a secret to use it. Write `${KEY}` in the tool argument:

- In `bash`, the reference is left intact and a quoting prelude is prepended, so every braced shell form works: `${KEY}`, `${KEY%/}`, `${KEY:-x}`.
- In every other tool, the raw value is substituted for plain `${KEY}`, because there is no shell to expand modifiers. A `${KEY%/}` there is blocked and nudged back to the plain form.

Resolution is gated: the dialog appears per call, `/afk` denies it while you are away, `/yolo` resolves without asking. Keys loaded with `read` are already approved, so later `${KEY}` uses skip the dialog. A supplied `value` does enter the transcript; use `${KEY}` for an existing secret instead.

## Do not

- Request unrelated variables. Ask for the exact keys the task needs.
- Print, echo, or log a resolved value into a file or a result.
- Write bare `$KEY`; it is passed through literally and is not resolved.
