---
name: pix-codemode
description: How to write `codemode` scripts that work the first time — tool identifiers, Promise.allSettled batches, filtering large results, and store/load limits. Use before batching several tool calls, chaining dependent calls, or filtering large tool output.
disable-model-invocation: true
---
# codemode — scripted tool calls

The script runs in a QuickJS sandbox: top-level `await` and `return` work, with no Node, file system, network, or timers.

## Call tools by their identifier

- Call `await tools.<identifier>(args)`. A tool named `mcp__docs__search` is `tools.mcp__docs__search`.
- The `codemode` system-prompt section names non-deferred tools and lists every namespace on one line. Deferred tools are not named there: look them up with `await api("name")`, `api("namespace")` or `api({ query, namespace? })`; `searchTools("query")` also works. `tool_search` itself is not a script tool: `tools.tool_search` failed 28 times in history.
- A name that differs from exactly one tool's only in case or punctuation calls that tool (`tools.Bash`, `tools.MCP__Docs__search`). `describeTool(name)` shows a schema; `ALL_TOOLS` lists every callable name.
- Tools with an output schema resolve to an object; `bash`, for example, returns `{ output, exit_code, ... }`, and `api()` / `describeTool()` show it. Others resolve to their text.

## Batch independent calls

```js
const r = await Promise.allSettled([
  tools.read({ path: "a.ts", limit: 80 }),
  tools.grep({ pattern: "TODO", path: "src", limit: 20 }),
]);
return r.map((x) => (x.status === "fulfilled" ? x.value : `ERR ${x.reason}`)).join("\n=====\n");
```

- Use `allSettled`, not `all`, so one failure does not hide the other results.
- Report rejected calls and error fields. Do not return only "done".
- Do not bundle a change and its check in one script. Inspect each result before the next step.

## Keep output small

- Filter in the script before returning: `split("\n").filter(...)`, `slice(0, 40)`, or pick JSON fields.
- `store(key, value)` / `load(key)` hold small state between scripts, not tool output. Large values are rejected.

## Common script errors in history

| Error | Fix |
|---|---|
| `tools.tool_search does not exist` | Call `tool_search` directly, outside the script, or use `api()` / `searchTools()`. |
| `SyntaxError: unexpected end of string` | Long strings with quotes or backticks: build them with template literals, or pass arrays. |
| `oldText matches more than once` | The inner `edit` call needs a unique match or hash anchors. |
| `Script aborted` | The user cancelled, or a call ran too long. Split the script. |

Shell parameter expansion (`${KEY%/}`) works only in `bash`. Pass plain `${KEY}` in other tools; a bare `$KEY` is not resolved there.
