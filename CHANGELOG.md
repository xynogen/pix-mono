<!-- markdownlint-disable MD013 MD024 MD033 -->

# Changelog

## release-20261229-0933

### Breaking changes

- audit cleanup of dead code, duplicates and public surface (3b7d551b) @xynogen/pix-pretty removes public exports: BG_ERROR, resolveBaseBackground, frameToolSection, sectionFrame, loadIconMode, saveIconMode, trimToUndefined and the types BundledTheme, ImageProtocol, UpstreamEditToolInput, UpstreamWriteToolInput, RenderDetails and PiPrettyDeps. RST and BG_BASE are now const.
- **env:** load read values into process env and require ${KEY} refs (0ab03b46)

### Features

- **pix-web:** accept a per-call 9router model on search and fetch (02997712)
- **pix-prompts:** give RPC replies colored sections and allow shell listing (8ef311b3)
- **pix-nudge:** skip the ls, grep and find nudges in RPC clients (4cfb0175)
- **pix-core:** make plan mode work in RPC clients (6abb2442)
- **pix-pretty:** color RPC permission prompts by severity (8d1d8547)
- **pix-nudge:** show tool and loop nudges in RPC clients (ef68ada2)
- **pix-pretty:** type RPC passwords in the client and format prompts as markdown (24749063)
- **pix-ask:** hide and show the questionnaire with alt+h (0bb57ae3)
- register terminal-only features only outside RPC hosts (460a5152)
- **gate:** opt into client password entry outside the TUI (359acde4)
- **gate:** deny dangerous commands in AFK and guard shell paths without a UI (7382cf4a)
- **pretty:** add resultCardRenderer and makeErrorResult (9a4c1354)
- **env:** add ask action to prompt the user for a value (535d1d9f)
- **proc:** add restart action (b1829fba)

### Fixes

- close the RPC gaps in notices, MCP UI and hints (bc71dadb)
- cancel open dialogs with the request that opened them (fc0b0308)
- show the whole request on approval prompts (b2f9e4af)
- **test:** keep test temp files in the sandbox and remove it after each file (edc6f0b5)
- **pix-pretty:** report a password that never arrives in RPC clients (82e52055)
- **pix-pretty:** no timer on permission prompts in RPC hosts (68698d41)
- **pix-ssh:** re-prompt on a wrong remote sudo password (7052892c)
- **pix-9router:** request usage in streamed responses (aa539a91)
- **pix-9router:** declare thinking levels from router thinking_levels (191e220a)
- **gate:** do not read a grep search regex as a Windows path (842f44b0)
- handle RPC hosts: warnings, expired prompts, mode notices and TUI-only texts (9b32c892)
- disable TUI-only features outside the TUI (4f945953)
- **prompts:** tell non-TUI hosts not to write directives, also from skills (a7904848)
- **ask:** explain missing text input and panels outside the TUI (20e30eee)
- **prompts:** send display directives only to the TUI (ff0247d1)
- **plan:** run /plan through arguments and select dialogs outside the TUI (d9e57bf4)
- **ask:** offer one single-select question outside the TUI (a398c800)
- **gate:** enter passwords in a desktop dialog outside the TUI (a9b5fd20)
- **proc:** do not block RPC startup on the orphan dialog (26fad9e6)
- **gate:** ask permission through select dialogs outside the TUI (98e33692)
- **ask:** use select dialogs outside the TUI (7a7087d3)
- **edit:** use file paths exactly as written (2fdcc882)
- **footer:** reset the speed figures when a session is replaced (5bfaa5ab)
- **subagent:** release the session when startup fails (8d4a8344)
- **mcp:** do not revive a replaced session (9b2825b5)
- **gate:** decide every protected path and close cancelled dialogs (081fc83b)
- **mcp:** use one connect path and report cancelled calls (e1bc3288)
- **subagent:** enforce allowed_tools and report failures (528b66f0)
- **mcp:** mark failed results as errors by default (5bc58cee)
- **mcp:** ask before dropping unsaved tool changes (ad965d68)
- **gate:** block dangerous shell commands without a UI (24a31ee9)
- **data:** cache the model lookup indexes (fc6e3e05)
- sanitize terminal output in one place and gate shell-fed text (d5e289a5)
- resolve audit defects in runtime, tools, gate and panels (fef3daf3)
- **display:** keep Kitty image payloads out of Markdown source (a8d820f7)

## release-20261216-1702

### Fixes

- **ssh:** only treat rejected credentials as auth failure in login probes (bcbd9312)
- **core:** prevent thinking level changes while drafting (74128e6c)

## release-20261210-0907

### Features

- **pix-skills:** freecad skill keeps the helper library in lib/helper (ad7da14f)
- **pix-skills:** sync freecad skill with the template (824b3d01)
- **pix-proc:** interactive PTY mode with send and screen actions (036dfc70)
- **pix-skills:** freecad skill notes CalVer versioning and scopes the ShapeFix claim (6f5e33ae)
- **pix-skills:** expand freecad skill with API pitfalls, availability checks and template architecture (68ca4e67)

### Fixes

- **pix-codemode:** skill describes the codemode prompt section, api() lookup and tool name matching of pi 1.9.0 (c1ddb4db)
- **pix-proc:** run on Windows and add common keys (69a104fa)

## release-20261208-1030

### Features

- **pix-display,pix-pretty:** copy button uses the icon catalog and sits next to the language (e6fafe37)

## release-20261208-0909

### Features

- **pix-pretty,pix-ssh,pix-sudo:** render ssh/sudo read/write/edit like the file tools (45168293)

## release-20261206-2335

### Features

- **pix-optimizer,pix-runtime:** add ste mode with three levels (cebe88f7)

### Fixes

- **pix-optimizer:** link workspace pix-runtime so ste icon and setting resolve (9a3c28fa)

## release-20261204-1556

### Features

- **core:** continue /loop on every stop until the model writes ::loop[done] (cde3b63b)
- **core:** render /loop as one row with an ordered status widget (c709a404)
- **core:** show /loop status with a loop icon (735967e6)
- **core:** add opt-in task continuation with /loop (c8218c22)

### Fixes

- **core:** record why /loop ended and stop warning on a clean finish (fdef98dc)

## release-20261204-1036

### Features

- **mcp:** honour Pi mcp.json protocol pin for MCP 2026-07-28 (0a98e1a0)

### Fixes

- **subagent:** count sub-agent spend in the session cost (e372eccb)

## release-20261201-1753

### Fixes

- **pix-sudo:** remember the validated password for 30 min (89b6a49a)
- **deps:** override cross-spawn to 7.1.2 (ca3f6b97)

## release-20261130-1858

### Features

- **prompts:** point models at root file actions and rerun timed-out calls (ab57fbea)
- root-owned file read, write and edit for sudo_run and ssh_run (a614c540)

### Fixes

- **pretty:** keep wrapped call titles and status rows in the body column (71944330)
- **pretty:** indent file and diff frames into the body column (3aae367c)

## release-20261130-1652

### Features

- **display:** size images by width percentage (cca5fc28)
- **display:** frame images and render them in table cells (2c72af70)
- **pix-pretty:** share the command result card frame (15f4ab9a)
- **pix-9router:** forward Pi image aspect ratio to 9Router (363a5b53)

### Fixes

- **gate:** classify Bash commands from the parsed AST (55439498)
- **display:** clear Kitty images when Pi quits (a5be1df1)

## release-20261129-1143

### Features

- **pix-skills:** add freecad skill (19d3b443)
- show each widget row's id before its dim detail (6e499add)
- **pix-proc:** stop processes another session started (1f52b59e)

## release-20261129-0431

### Features

- **pix-pretty:** own the tool-result body column (5a44e811)
- **pix-display:** fold a code block from anywhere on its header (46bb8f01)

## release-20261128-1842

### Features

- **pix-display:** show sortable table header arrows (66c55cc2)

## release-20261128-1810

### Features

- **pix-display:** number framed code lines (1c23e280)
- **pix-display:** fold a code block from its frame arrow (7ede4dc8)
- **pix-display:** copy a code block from its frame header (84d2f269)

## release-20261128-1420

### Fixes

- **pix-prompts:** track the work, not keywords (5ada9b60)

## release-20261128-1318

### Features

- **pix-9router:** register and generate image models (ebec6031)

## release-20261127-2036

### Features

- **pix-display:** sort tables by clicking column headers (e88dd384)
- **pix-display:** render clickable fold directives (590fd496)

### Fixes

- **pix-display:** enlarge link badge click target (6ea92848)

## release-20261127-1120

### Features

- **pix-nudge:** name on-demand skills in the first-turn orientation (16863c6f)
- **pix-core:** keep read_skills always on instead of deferred (8d23d2db)

## release-20261127-1042

### Features

- **pix:** one search look for /pix lists; columns and priority colors (eda35834)

### Fixes

- **pix-9router:** separate adjacent user turns so 9router does not glue their text (3eb36f9c)
- **pix-display:** downscale images to their cells before sending them (61410089)

## release-20261127-0408

### Features

- **pix-core:** let /pix extensions turn pix-gate off, with a warning in the prompt (b16f9e77)
- /pix Extensions panel, standard sub-tabs and keys (bdf9ad4f)
- render /btw and /agent cards with the main display pipeline (b058427e)
- **pix-display:** frame Mermaid diagrams like display math (cff125ac)

### Fixes

- **pix-display:** reset the badge background at a table cell edge (9cd5eca8)

## release-20261125-0859

### Fixes

- **pix-display:** heavy rule under the table header (164e32b3)

## release-20261125-0241

### Fixes

- **pix-display:** stop badge tint bleeding past the text (661af9e4)
- **pix-display:** apply table changes on /reload (8dddf72a)
- **pix-display:** draw Markdown tables without a background (36b0adbc)

## release-20261124-2133

### Features

- **pix-display:** themed Markdown tables with alignment and stripes (e63e85a8)
- **pix-display:** LaTeX and Mermaid images, unified ::card, drop ::chart (d150a0af)
- **pix-pretty:** re-export image and capability helpers from tui (06f4f65d)
- **pix-runtime:** add npm-prefix for on-demand package installs (826417a5)
- **pix-display:** render display directives in assistant replies (81f14f33)

### Fixes

- **pix-display:** accept Windows paths in ::image (2b6b1f37)
- **pix-core:** pin dependency ranges to the versions bumped in bfc96218 (9d039616)
- **pix-runtime:** keep /pix open across a package panel's steps (31858610)
- **pix-9router:** treat gpt-6 models as image-capable in the vision fallback (c7bf90ff)
- **pix-find:** match the SDK glob semantics on the FFF path (8386c92c)
- support pi 1.6.0 readonly render output (5fc6cc7e)

## release-20261119-1533

### Features

- **prompts:** unify approval labels as aligned "Allow — <verb> <object>" / "Deny — ..." (5e4f6e0f)
- **pix-sudo,pix-ssh:** add nuclear-only "Allow root for this session" (510ec554)
- **pix-skills:** add swamp workflow skill (06a76e59)

### Fixes

- **pix-runtime:** share unattended state across per-extension event wrappers (6e5dc619)
- **pix-aria2:** name downloads from the requested URL, not the redirect hash (9a843426)
- **pix-proc,pix-aria2:** issue handles through uniqueLfid (eaaa8a5d)

## release-20261116-1350

### Fixes

- **pix-nudge:** steer the model to search deferred tools by task before bash (7e1ef76b)
- **pix-prompts:** require evidence for assumptions and broker secrets by reference (3ad0e70b)
- **pix-diagnostics:** confirm clean rechecks when typescript-language-server stays silent (dd0b3f6e)
- list only top-level folders in home or filesystem root (fbb8e41f)

## release-20261113-2343

### Fixes

- stop tool results repeating the call row title (5e985143)

## release-20261113-1047

### Breaking changes

- merge tool groups into action tools and ship per-package usage skills (16c84572) tool names change. - pix-web: `fetch`, `search` -> `web` (actions fetch, search) - pix-astgrep: `ast_outline`, `ast_read_symbol`, `ast_read_enclosing`, `ast_search`, `ast_replace`, `symbol_search` -> `ast` (actions outline, symbol, enclosing, search, replace, symbols) - pix-diagnostics: `lsp_diagnostics`, `lsp_navigation`, `lsp_diagnostic_mark` -> `lsp` (actions diagnostics, navigate, mark); the mark action's own `action` field is now `op`

### Features

- **skills:** ship a usage skill for every tool package (661dae27)
- **graph:** add analyze action for hotspots, hidden coupling and untested files (3ba451f5)
- **ask:** reject single-select options that bundle subsets (f5adbf7f)
- **subagent:** add /agent command with display-only result card (b52383cd)
- **runtime,pretty,data:** add host/tui/ai and fs/crypto/net facades with import lint (e19f122b)
- **runtime:** own project .pi layout; python_run installs packages into .pi/pix-python/venv (ca3171c7)

### Fixes

- **mcp:** use recheck's pure-JS backend on Windows (fddeef41)
- **sudo:** pass the validated password to the command run (fbdff6d7)
- **diagnostics:** keep output when one line exceeds the byte cap (9f2c5d14)
- guard every feature extension entry with once() (a84b21de)
- route platform checks and data-loss writes through runtime (de2ac90a)

## release-20261111-0932

### Fixes

- **gate:** redirect .env access to read_env when installed (eae7ebb2)
- **pretty:** limit history chips to user Markdown (edc36e51)

## release-20261110-1135

### Fixes

- **mcp:** check indexed access in source and tests (aec3ca7e)
- **models:** reload the picker from a live router refresh (38030be8)

## release-20261110-1524

### Fixes

- **ui:** structure tool results and separate sub-action titles (662121b6)

## release-20261110-1053

### Features

- **ssh:** share file operations with local tools through SFTP (2488ca60)

### Fixes

- **pretty:** hide transcript images while overlays are visible (dfd7d499)
- **prompts:** favor context and judgment over rigid task rules (eb12328f)

## release-20261110-0146

### Features

- **pix:** add session-scoped nuclear approval mode (342333fb)

### Fixes

- **pix-footer:** show approval mode before service statuses (dbb96e94)
- **pix-ssh:** prompt safely for changed host keys (992cba44)
- **pix-ask:** clean up TUI and RPC cancellation lifecycles (5d73f0d6)
- **pix-voice:** respect cancellation before writes and playback (4ff7657a)
- **pix-runtime:** enforce UTF-8 byte limits across tools (b7f8871b)
- **pix-runtime:** centralize cancellation and harden tool abort handling (9e45bb92)

## release-20261109-1214

### Fixes

- **pix:** notify only when SSH and sudo need input (ad5cb2b6)

## release-20261108-1538

### Fixes

- **pix:** preserve user control in optimizer and SOP (5cb273c9)

## release-20261108-0303

### Fixes

- **pix-mcp:** unify MCP tool labels and error status (434b307c)

## release-20261106-1933

### Fixes

- **pix-runtime:** preserve zero NVIDIA GPU usage (d15cc4cd)

## release-20261106-1752

### Fixes

- **pix-mcp:** route SDK diagnostics through runtime UI (3dedc0f6)
- **pix:** use welcome overlay and preserve OAuth issuer stamps (cc6d3fa4)

## release-20261106-1639

### Fixes

- **pix-runtime:** align settings UI and keep active tabs visible (b7970d1e)

## release-20261106-0958

### Fixes

- **pix-welcome:** read bundle version through host events (32b193c1)
- **pix:** contain MCP logs and improve runtime reliability (6c1cab7e)
- **pix-core:** correct render caches and session cost tracking (b544a8b8)
- **pix-footer:** group model context and cross-platform hardware stats (e024d8d8)
- **pix-welcome:** refine banner text colors and show bundle version (0951db83)

## release-20261105-0935

### Fixes

- **pix-pretty:** defer command highlighting until execution starts (259cd3b5)
- **scripts:** sort packages in dev-link so settings order matches on every OS (bb9691e2)
- **pix-core:** skip a missing or broken member instead of failing Pi startup (aad72d5b)
- **pix-footer:** pad footer one column from each edge (aede07bc)
- **pix-proc:** align widget timer flush right, show processes from other agents (e3566a84)

## release-20261104-1532

### Features

- **pix-footer:** show CPU/GPU/RAM/temp and a clock on the right (7766ee4a)
- **pix-pretty:** solid status rule that fades in and out at both ends (802fb54f)
- **pix-footer:** group the model block with live data flush right (7f947ae1)
- **pix-diagnostics:** show last-check age at the right of the LSP widget (86ad57d5)
- fade every cut tool preview and show the expand key in its footer (e7f0b771)
- **pix-notify:** sound/popup when the agent waits on you (85b7a502)
- **pix-graph:** resolve tsconfig path aliases and mock specifiers (2df8a3a1)
- **pix-graph:** fold impact per package when direct dependents overflow (2cc00430)
- **pix-nudge:** point a grep for one identifier at graph impact (3b463621)
- **pix-nudge:** repeat a nudge every 5th shell use of its category (e28efb65)
- **pix-graph:** class member nodes and PageRank seed tie-break (bbcdf290)
- **pix-graph:** rebuild a stale graph before query/impact, fold large impact (9c85245f)
- **pix-core:** weight native tools inside tool_search ranking (9d2c6655)
- **pix-nudge:** point whole reads of large source files at ast_outline (91267617)
- **pix-graph:** link same-file uses of top-level declarations (f111cbd3)
- **pix-graph:** add references edges and stale-graph note (362159b6)
- **pix-core:** rank native tools above MCP in tool_search results (a493cced)
- **pix-nudge:** name deferred tools and load nudge targets (79419ce4)
- **pix-graph:** add impact action for reverse dependencies (101fe878)
- **pix-skills:** add agents skill (ec2cc323)
- **pix-codemode:** fill child-call rows to the width and fade the args (fcdf51a5)

### Fixes

- **pix-runtime:** adopt reloaded section schemas into the surviving runtime (790913bd)
- **pix-write:** keep the create preview while a new chunk highlights (73391738)
- **pix-notify:** list only notification sounds and shorten the herdr note (7c67a9f1)
- **pix-runtime:** keep TUI prototype methods in the /pix settings panel (fba656db)
- **pix-proc:** confirm orphan cleanup in the shared overlay, Keep first (5f315a23)
- make tool descriptions findable by tool_search (8cf6a13c)
- **pix-core:** keep reads above the first edited line unmasked (4673fb28)
- **pix-diagnostics:** name references and callers in lsp_navigation description (70b99615)
- **pix-core:** keep tool output under 2,000 chars unmasked (04d04bf9)

## release-20261103-1431

### Features

- **pix-write:** fade the last rows of the collapsed content preview (e1b6bf3a)
- **pix-voice:** fade the last preview rows of collapsed output (53d1c674)
- **pix-sudo:** fade the last preview rows of collapsed output (6afe3b05)
- **pix-ssh:** fade the last preview rows of collapsed output (4b941815)
- **pix-web:** fade the fetch/search preview instead of a hard cut (953d5d3c)
- **pix-skills:** fade long skill results and truncated picker rows (3fe8cc33)
- **pix-pretty:** fade truncated previews instead of a hard cut (0b809d84)
- **pix-runtime:** open a /pix tab directly with /pix <tab> (91909b3b)
- **pix-models:** make /model open the pix picker (c5e9f056)
- **pix-footer:** mark estimated session cost with ~$ (4b1e1438)
- **pix-skills:** add report skill (ba3a188e)
- **pix-nudge:** steer bash toward powershell on Windows (9d59aebd)
- **pix-runtime:** cycle the Pi theme from /pix settings (1bb89d11)
- **pix-themes:** add 8 dark themes (5d27751b)

### Fixes

- **pix-runtime:** stop a child whose output passes maxBuffer (73cc950a)
- **pix-models:** register only /model (71b97b1c)
- **pix-ask:** short, fixable argument errors (dd69892a)
- **pix-edit:** short, fixable argument errors (d642292b)
- **pix-update:** warn when packages stay old on stale npm metadata (7f999732)
- **pix-mcp:** use the host keyHint for the expand hint (4553dc9e)
- **pix-mcp:** refuse non-web OAuth authorization URLs (ba4dfaca)
- **pix-runtime:** start Windows helpers from / under WSL (85e2d903)
- **pix-skills:** keep English technical terms in report skill (9fae297b)
- **pix-prompts:** keep English technical terms untranslated (41c9b502)
- **pix-pretty:** fade overflowing widget rows instead of an ellipsis (15073c81)
- **pix-toolbox:** list always-on, then direct, then deferred tools (e21e96d5)

## release-20261101-2052

### Features

- **pix-runtime:** embed web, optimizer, tools, and MCP settings in /pix (f96d19c3)
- **pix-runtime:** integrate standalone package settings into pix (63389fcf)
- **pix-todo:** add compact live progress widget (b33f6b96)
- **pix-pretty:** add composable text fade for activity widgets (87fd1239)

### Fixes

- **pix-runtime:** order /pix tabs by how often they change (406b962a)
- **pix-core:** unify activity widgets and refresh branding (2ef0ab0c)

## release-20261031-1518

### Fixes

- **pix-core:** enable PowerShell on Windows and prepare patch release (f4646e1f)

## release-20261030-1143

### Fixes

- **ui:** clarify tool counts and align web result previews (c423e164)
- **pix-welcome:** add top margin to startup banner (4fb56193)
- **pix-mcp:** adjust logger handler lifecycle (d69707f5)
- **pix-welcome:** render startup banner above notifications (aad1cabf)
- **pix-nudge:** separate MCP and native deferred counts (aa00f6ea)

## release-20261029-1631

### Fixes

- **pix-pretty:** keep widget order stable (90049771)

## release-20261029-1231

### Features

- **pix-core:** add working timer and opt-in continuation reminders (a9992e46)

### Fixes

- **pix-voice:** keep Cartesia default model name generic (a97d7a6b)
- **pix-voice:** merge Cartesia model migration (#22) (a85f0c49)
- **pix-voice:** refresh speech models and provider request formats (4bc0eacd)
- **pix-9router:** merge router reasoning capability fix (#24) (0db75d0b)
- **pix-models:** fill missing thinking level maps at runtime (5d3d9c1e)
- **pix-9router:** read reasoning from router capabilities first (1b862b60)
- move Cartesia text-to-speech to sonic-3.6 before October 20 (1146bba7)

## release-20261029-0952

### Fixes

- **pix-gate:** keep commands in tool cards and simplify approval prompts (f07f04c1)

## release-20261028-1625

### Fixes

- **pix-nudge:** terser capability reminder naming only registered tools; clearer loop and bash nudge text (9a6263ac)
- **pix-commands:** /btw publishes once, prunes finished jobs, disposes a session whose setup failed (194a10ec)
- **pix-grep:** FFF searches case-sensitively like ripgrep; ignoreCase uses the SDK path (f80efea5)
- **pix-voice:** a failed dictation start no longer arms hold-to-talk (4348ee49)
- **pix-skills:** stream remote files with a running byte cap (13c37057)
- **pix-aria2:** kill the daemon when RPC never comes up; respawn after a crash (c21b8f92)
- **pix-astgrep:** real line diff in previews, single-pass rewrite, atomic writes (c3eaaf8c)
- **pix-optimizer:** report a failed toggle save instead of an unhandled rejection (6b97306f)
- **pix-models:** Esc closes the picker even while models reload (c4475de1)
- **pix-ask:** headless cancel keeps partial answers; dedupe multi-select numbers (dcfc5c2a)
- **pix-graph:** parse CLI flags with util.parseArgs; create .pi/graph before writing legacy HTML (c4f2763a)
- **pix-data:** a cache in an old shape refetches instead of throwing; atomic cache writes (8a1cd57f)
- **pix-sudo:** do not register sudo_run on Windows (5db9cfdb)
- **pix-voice:** no placeholder 9Router URL; provider needs URL and key (1566e900)
- **pix-9router:** no placeholder base URL; stay unconfigured until NINEROUTER_URL is set (bfbdb5ad)
- **pix-web:** fail closed on DNS errors, block reserved ranges; no default 9Router URL (8afcf25f)
- **pix-mcp:** atomic OAuth token writes; callback server answers 400 to a malformed Host (a6a5b01f)
- **pix-ssh:** reject hosts and users that ssh would parse as options (d51d979f)
- **pix-gate:** strip g/y flags from user rules so matching stays stateless (85e2fe36)
- **pix-search:** repaint the @ picker when the async file list arrives (ab0bff77)
- **pix-diagnostics:** restart crashed LSP servers, deadline initialize and requests, honor abort (b9e0d539)
- **pix-proc:** handle spawn errors, never signal pgid <= 1, report log write failures (af805b93)
- **pix-update:** a timed-out or killed update no longer reports success (e7d4eaa2)
- **pix-subagent:** resume waits for the previous run, owns its abort controller, keeps stopped (a262325a)
- **pix-welcome:** append missing .gitignore rules instead of rewriting; ask once per repo (dfea17f4)

## release-20261028-1106

### Fixes

- **pix-prompts:** SOP forbids handing users commands the agent can run (4f87c37c)

## release-20261028-1035

### Features

- **pix-pretty:** clickToggle helper; nudge, subagent and btw cards expand on click (4899473e)
- **pix-nudge:** click a nudge card to expand/collapse it, like tool results (718bfae2)

### Fixes

- **pix-nudge:** orientation row reads '<n> tools · <n> deferred · <n> capabilities' (4f6e8bfe)
- **pix-nudge:** expanded nudge card shows the exact text sent to the model (42eeb072)
- **pix-runtime:** validate gate.autoApprove regex, drop invalid patterns with a diagnostic (5313db03)
- **pix-ssh,pix-sudo,pix-pretty:** one-time Allow is not remembered, exhausted password never runs (d55f9f46)

## release-20261027-1818

### Fixes

- **pix-ssh:** re-check key auth when a password is cached, add fresh option, report auth method (3f391371)

## release-20261027-1205

### Features

- **pix-ssh:** add "Allow for this session" approval choice (cc643e81)
- **pix-core,pix-toolbox:** unify always-on tools (read, bash, edit, write, tool_search, codemode) (dd227e96)
- **pix-python,pix-sudo,pix-ssh,pix-env:** intent heads the approval modal (b4df54e0)

### Fixes

- **pix-pretty:** align command preview body under the tool name (273ade1b)

## release-20261026-1156

### Features

- **pix-nudge:** only name tools the session has; nudge inline python to python_run (2cdb578f)
- **pix-python:** python_run tool for local Python snippets (b4e7ab77)
- **pix-pretty,pix-runtime:** multi-value overlay approval; python3 in binary catalog (ecebdfa2)
- **pix-nudge:** unified collapsed nudge card; nudge backgrounding and heredoc file writes (b9ee2a9d)
- **pix-pretty:** add nudge icon key (hint, not warning); bump 1.33.0 (a336fb75)
- **pix-nudge:** steer by measured session misses (5e7df85c)

### Fixes

- **pix-python:** render the code viewer once args are complete (a3e46e7c)

## release-20261023-1741

### Features

- **pix-skills:** add long-task skill (575ff4c7)
- **pix-core:** mask older tool output over the compaction threshold (4d3e67b2)
- **pix-edit:** return fresh anchors after a successful edit (242a2ae1)
- **pix-grep:** add LINE#HASH edit anchors to match rows (86eddf3c)
- **pix-diagnostics:** opt-in syntax guard for edits (433874cf)
- **pix-runtime:** add edit section and compaction mask knobs (3f983727)

### Fixes

- **pix-subagent:** ask for a structured brief in the prompt field (fa297ba2)
- **pix-mcp:** register direct tools in a stable order (b6a24256)
- **pix-proc:** show one line per command in widget and modal (4d35926e)
- **pix-core:** mask stale reads, load grep/find as core tools, bump pins (3917df3f)
- **pix-grep:** steer to a narrower query before cursor paging (88f9c79f)
- **pix-read:** suggest similar file names on ENOENT (08d5a2fe)
- **pix-todo:** send reminder as visible message, not system-prompt rewrite (f649b2a5)
- **pix-edit:** show current anchors on stale or out-of-bounds anchor (f1f04f39)
- **pix-diagnostics:** report only errors after edit/write (311f2047)
- **pix-nudge:** deliver nudges in tool results and add doom-loop detection (b6023433)

## release-20261022-1801

### Features

- **pix-graph:** parse non-TS languages via shared ast-grep engine in pix-runtime (294686a8)
- **pix-graph:** resolved imports, module boundaries, agent-written summaries (06996bf7)

### Fixes

- **pix-graph:** stem match needs the shared prefix to cover the shorter word (0f88b810)

## release-20261022-1107

### Features

- **pix-pretty:** clickable OSC 8 paths in tool headers (3b485b52)

### Fixes

- **pix-diagnostics:** indent results under the tool name, color rows by priority (e21c6a3b)
- **pix-diagnostics:** never return the previous edit's diagnostics, sync edits incrementally (5134dac2)
- **pix-codemode:** align tool_search rows with the heading (b582e0bb)
- **pix-todo:** count only user prompts for the todo reminder (44221e0a)
- **pix-subagent:** indent agent_control info under the tool name (94c828d0)
- **pix-runtime,pix-proc:** split glued LFID words, keep proc names across sessions (34e9d1fb)
- **pix-toolbox,pix-mcp:** respect host tool restore and non-object MCP results (4c83e1a6)
- skip auto-compaction on aborted runs, prefer host tool durations (2e4f06fb)
- **pix-search,pix-graph:** run rg with --no-config (3d7f1227)
- **pix-core:** adopt pi 1.4.0 summary strategy in compaction (eea7d328)
- **pix-models:** step thinking levels per model via pi-ai getSupportedThinkingLevels (94f1ca01)

## release-20261021-1644

### Fixes

- **pix-codemode:** render tool_search as an indented, aligned tool list (f240434e)

## release-20261021-1613

### Fixes

- **pix-mcp:** stop stray action from shadowing proxy modes (ead6f43c)

## release-20261021-1042

### Fixes

- **bun.lock:** restore @modelcontextprotocol/sdk 1.32.1 entry for frozen install on bun 1.3.13 (676b9cd1)
- **pix-prompts,pix-optimizer:** tool_search-first SOP, narrower ponytail comment rule (66cfa44b)

## release-20261016-1639

### Fixes

- **pix-skills:** rewrite bundled skills for accuracy and token efficiency (31403455)

## release-20261016-1434

### Fixes

- **pix-proc:** sync /proc modal with widget (hide removed/expired procs) (7b72dfe1)

## release-20261016-1311

### Fixes

- **pix-pretty:** highlight common bash and PowerShell commands; fix(pix-codemode): show total time in call header; fix(pix-ssh): mark required params per action (eddc3164)

## release-20261016-1003

### Fixes

- **pix-footer:** add optional width-aware wrapping (3b3146aa)

## release-20261016-0919

### Features

- **pix-env:** add gated env writes and validate explicit paths (d9970fb4)

### Fixes

- **pix-edit:** prefer hash anchors before exact-text fallback (7715772a)

## release-20261015-1054

### Fixes

- **pix-core:** repair multilingual AST and streamline LSP contracts (3281b67a)

## release-20261015-0929

### Fixes

- **pix-optimizer:** preserve piped and redirected command output (597cc9ae)

## release-20261014-1048

### Features

- **pix-models:** split /models picker into Chat, Classifier and Image tabs (ee3c9d42)

## release-20261010-1914

### Features

- **pix-prompts:** route user choices through ask_user in SOP (9af04df4)

### Fixes

- **pix-prompts:** make bash last resort and move tool rules into tools (4aa52bd2)
- **pix-core:** trim oversized messages so compaction can proceed (ed05e001)
- **pix-welcome:** stop auto-ignoring .pi-lens (0a624d51)
- **pix-prompts:** sync tool reuse assertion with SOP (4fb531dd)
- **pix-mcp:** align tool spacing with self-rendered shells (a44a79e4)
- **pix-prompts:** keep compact multilingual style in SOP (09c2e9e7)
- **pix-prompts:** use context-aware permissions and proportionate process (3bc58d64)
- **pix-mcp:** share discovery and protect config writes (dccd65b1)
- **pix-subagent:** separate rendering and use structured agent rows (f2225cb1)

## release-20261006-1644

### Features

- **pix-edit:** support exact-text edits beside hash anchors (f39eb373)
- **pix-edit:** use shared hashline anchors for read and edit (80872f24)
- **pix-runtime:** unify service settings and add footer controls (e9d7e2f2)
- **pix-pretty:** share highlighted parameter previews across tools (90686230)
- **pix-core:** show plan modification age in modal (14488398)
- **pix-codemode:** add Pix renderers and install integration (32cf5d99)
- **pix-diagnostics:** check LSP after edit and write (576bac41)

### Fixes

- **ci:** make hyperlink rendering tests terminal-independent (9e4531b5)
- **ci:** declare runtime dependency for test scripts (921191cc)
- **deps:** update proxy-addr to 2.0.8 (081bf3e6)
- **pix-codemode:** preserve direct tool renderers (e6b15ad8)
- **pix-codemode:** hide script output in child result previews (8968ec83)
- **pix-9router:** detect cached GPT reasoning models (016ea9a4)
- **pix-codemode:** share compact rows across tool call paths (8a5acdd7)
- **pix-read:** preserve anchored text for codemode callers (4e401ac9)
- **pix-codemode:** render nested results beneath their tool calls (308d5c10)
- **pix-edit:** reject mixed edit formats in the tool schema (a00a8f2d)
- **pix-pretty:** align tool lifecycle rendering and codemode calls (b01dc6aa)
- **ci:** resolve runtime icon catalog from local source (d29d4002)
- **pix-update:** show the extension update command (63527157)
- **pix-pretty:** show final shell call status (528a59a9)
- **pix-codemode:** preserve native execution and wrap JSON output (816063f8)
- **pix-core:** guard plan edits without restricting other tools (8588f051)
- **pix-diagnostics:** match file URIs and confirm empty diagnostics (22fd9db7)
- **pix-commands:** give /btw recent main-session context by default (20412298)
- **pix-pretty:** use one tab for the shared body pad (ba368b0d)
- **pix-pretty:** align tool result bodies under the tool title (cb32691b)
- **pix-pretty:** drop the 2-space indent from tool result bodies (e49f6449)
- **pix-welcome:** set quietStartup so Pi's startup header stays hidden (887597f7)
- **pix-pretty:** align shell result body with the running title (cb29f0d5)
- **pix-pretty:** align running titles and command previews (3383fd3e)
- **pix-core:** sort saved plans by update time (44f64246)
- **pix-pretty:** add missing widget separators (026b641f)
- **pix-codemode:** wrap native tool after session start (26fa1c6f)

## release-20261002-0920

### Fixes

- **pix-skills:** hide all bundled skills from the automatic prompt (6786a258)

## release-20261001-1749

### Features

- **pix-graph:** fade the hover focus and add a show-all-links toggle for large graphs (b9088737)
- **pix-graph:** replace the vis-network view with a d3-force canvas graph (f667580d)
- **pix-core:** shift+tab toggles plan mode, tab cycles thinking level on empty prompt (30c39ef6)
- **pix-graph:** write an interactive graph.html view (a90c1af0)
- **pix-mcp:** support Pi mcp.json exposure, auth.provider, !command, instructions, panel fields (731542eb)
- **pix-toolbox:** sort tools by state (enabled, deferred, disabled), then by name (44bcc30c)
- **pix-astgrep,pix-env:** register tools with deferred exposure so toolbox can defer them (9de422bb)
- **pix-mcp:** make resource tools opt-in and batch direct-tool skip warnings (8f4abd56)
- **pix-models:** show classifier models in their own picker section (af40820e)
- **pix-9router:** register System One classifier models (4c429ad3)
- **pix-pretty:** add model.classifier icon (051096e8)
- **pix-toolbox:** Tools/MCP tabs and enabled/deferred/disabled states with ctrl hotkeys (dbd36495)
- **pix-core:** declare only core tools, defer the rest behind tool_search (f1db0d66)
- **pix-core:** Tab in an empty prompt toggles plan mode, footer shows a mode icon (1ab5d11d)
- **pix-skills:** $ skill picker with local fuzzy match and skills.sh search (98d19c7a)
- **pix-runtime:** add tempDir() and projectDir() path helpers (30c96bb3)
- **pix-proc:** /proc modal refreshes status and log every second (98f0d6fc)
- **pix-proc:** /proc opens a process modal with log view, stop, and remove (54862060)
- **pix-runtime:** run user ! commands via PowerShell on Windows, $SHELL on POSIX (92543421)
- **pix-runtime:** add per-OS user shell selection (ba719372)
- **pix-core:** show plan edit as a prompt chip (04e41dd4)
- **pix-core:** model-driven plan edit, plan mode on new/edit, t and ctrl+alt+p toggle (2062106f)
- **pix-core:** add /plan mode with plan manager modal (CRUD) (cbac927c)
- **pix-display:** render <prompt name> tags as prompt chips (f4e0790f)
- **pix-runtime:** add paste.prompt icon for prompt chips (9231c2b8)
- **pix-runtime:** per-OS audio and safe-path jobs, voice on Windows (1a6482df)
- **pix-gate:** two-choice project trust prompt (fa6644bd)
- **pix-models:** save model and thinking prefs per project (1eea9cc7)
- **pix-ask:** clipboard image via pix-runtime os layer (adds Windows) (005360f3)
- **pix-pretty:** warnBinaryMissing — one warning per missing binary per session (c118a21e)
- **pix-runtime:** exec layer (runTool/spawnTool/runToolSync) and os jobs (openTarget, runGit, readClipboardImage) (420aaffb)
- **pix-voice:** resolve ffmpeg/players via catalog, download ffmpeg on Linux (770fa7e4)
- **pix-aria2:** auto-install aria2c on Windows via binary catalog (43ec6bc9)
- **pix-hunk:** auto-install hunk via binary catalog (2a772674)
- **pix-optimizer:** resolve and auto-install rtk via binary catalog (79d4cfc6)
- **pix-pretty:** tool-status reporter; fix fff index dir on Windows (55e8920b)
- **pix-runtime:** binary catalog, resolver, downloader and /pix Binaries tab (f629039c)
- **pix-powershell:** pretty-render Pi's powershell tool like bash (ca7aafa0)
- **pix-gate:** gate PowerShell and Windows commands, harden rules (99cd99ac)
- **scripts:** add Windows PowerShell installer and uninstaller (7e26923d)

### Fixes

- **pix-runtime:** skip the WSL powershell.exe test on Windows instead of an early return (99ee9886)
- **pix-graph:** rebuild graph.html when the renderer changes (6b401067)
- **pix-graph:** fade inferred edges, flat edge colors, fix canvas row growth (039d8d09)
- **pix-core:** show plan mode and plan chips as icons, drop the plan label (6f0e26d4)
- **pix-toolbox:** resolve hash-suffixed MCP tool names (aa9ba799)
- **pix-prompts:** load bundled SOP.md on Windows (4d7d6fce)
- cut ~4.6k system-prompt tokens per turn (63b2dede)
- **pix-pretty:** cache ViewportText output for each recent width (1aed528c)
- **pix-core:** defer optional tools and clean reload behavior (7203973d)
- **pix-diagnostics:** show file names, not full paths, in the widget on Windows (79e02593)
- **pix-skills:** remote skill with nested files failed on Windows (Unsafe remote path) (92b70b4c)
- use .ts relative import specifiers (jiti misses .js first) (cf4da9bc)
- **pix-mcp:** load the MCP client and recheck only when a server connects or a regex search runs (b1012a93)
- import pi-tui Text statically instead of require() in each factory (8381753a)
- **pix-graph:** load the build pipeline and typescript only on graph build (c6780901)
- align tool views and cache graph builds (b21f4743)
- **pix-web:** render search and fetch results as markdown (95f20c61)
- update hono, ip-address and qs in lockfile past advisories (e1f3454d)
- bump fast-uri and undici overrides past new advisories (abfd3fd2)
- **pix-web, pix-mcp:** web fetches honor io.timeoutSec, mcp caches write atomically (705b6a7b)
- resolve home via pix-runtime homeDir() so paths render on Windows (38c25f17)
- **pix-commands:** /clear deletes only Pi's cache, not the whole temp dir (f39aa5b0)
- **pix-commands:** /clear asks before it deletes the cache (3dba35a5)
- **pix-runtime:** init retry, binary.json guard, lock errors, process-group kill (8a775c7e)
- **pix-runtime:** harden config writes, stdin EPIPE, namespace paths, checksums (08b5ae7e)
- **pix-mcp:** delete unset env vars on test teardown instead of writing "undefined" (6f82f123)
- **pix-proc:** skip POSIX-only lifecycle tests on Windows (fb59709b)
- **pix-runtime:** drop brackets around the selected /pix tab (a15a420e)
- **pix-mcp:** resolve test home from env in onboarding test (6f040fd2)
- **pix-toolbox:** persist disabled tools so new tools stay active (85239005)
- **pix-runtime:** binary.json holds overrides only (44c35d7c)
- **pix-models:** find Pi managed install when patching out /model (bf22112c)
- **pix-display:** chip Windows image paths, bump 0.2.2, pin in pix-core (c5229325)
- **pix-ask:** turn Windows image paths into paste chips (dbb17fbf)
- **pix-update:** run update commands via pix-runtime (Windows .cmd shims) (a5608646)
- **pix-mcp:** npm and URL opener via pix-runtime (works with npm.cmd on Windows) (09c85595)
- **pix-welcome:** pi/git checks via pix-runtime; show missing binary in panel (6dd1b25b)
- **pix-subagent:** detect git env via pix-runtime (c90b1e59)
- **pix-search:** git recency via pix-runtime; warn once when git is missing (8afb35d6)
- **pix-footer:** git status via pix-runtime; warn once when git is missing (950263c2)
- **pix-sudo:** run sudo via pix-runtime (b7cf09f6)
- **pix-ssh:** run ssh/scp/sshpass via pix-runtime; report missing ssh up front (de115078)
- **pix-runtime:** one line per row in /pix Binaries tab (47c9f7bf)
- **pix-runtime:** find Git Bash in Program Files when it is not on PATH (3f7c2e2a)
- **pix-update:** resolve commands via catalog, works without /bin/sh (03f3314e)
- **pix-search:** prefer Pi's bundled rg (63f4c3e8)
- **pix-voice:** show readable device name in dictation widget, bump 0.1.3 (caa7cb5a)
- **pix-voice:** keep long microphone names on one line (9d07e880)

## release-20260924-0036

### Breaking changes

- **pix-voice:** cut speak/transcribe to per-call input; edit models inline (2341ea6a) voice.json sttModels/ttsModels are replaced by sttNineRouterModel/ttsNineRouterModel. The speak model, play, and response_format parameters and the transcribe model parameter are gone.
- **pix-web:** merge /fetch and /search into one /web settings command (15ab1124) the /fetch and /search commands are removed; use /web.
- **pix-voice:** rename the tts tool to speak (a415bace) the model-facing tool name changes from tts to speak. A collapse setting for tts in pix.json no longer applies.
- **pix-voice:** move speech tools out of pix-9router into provider-neutral pix-voice (32230393) pix-9router 0.7.0 no longer registers transcribe, tts, /stt, or /9router. Install @xynogen/pix-voice and pick the 9router provider to keep the same behavior.

### Features

- **pix-voice:** cancel dictation with esc, bump 0.1.1 (46ca7206)
- **pix-voice:** push-to-talk dictation, mic list, language, optional cleanup (779daf55)
- **pix-pretty:** keep settings modal open and add in-modal choice list (ce256992)
- **pix-pretty:** share the color-coded provider picker across /fetch, /search, and /voice (64e58c0c)
- **pix-web:** add GLM web search provider (776ef55c)

### Fixes

- **scripts:** accept a manual first publish in the version guard (46e959d9)
- **pix-9router,pix-voice:** import pix-data by package; harden dictation (74e05fc7)
- **pix-subagent:** show one live row per background agent (e03b047d)

## release-20260923-1131

### Breaking changes

- **pix-9router:** remove fetch/search, keep audio tools (74f44521) pix-9router no longer registers fetch or search tools. Use @xynogen/pix-fetch instead.

### Features

- **pix-fetch:** add web search and clean tool schemas (3c2456c6)
- **pix-fetch:** add expandable provider settings (0251696f)
- **pix-fetch:** add You.com provider (014a3625)
- **pix-fetch:** manage provider keys in fetch settings (cb208b06)
- **pix-fetch:** render provider picker with the pix modal (4b98b244)
- **pix-fetch:** add firecrawl, jina-reader, and ollama providers (2edd2996)
- **pix-fetch:** add You.com fetch provider (26578471)
- **pix-fetch:** add provider-neutral fetch tool (5b216148)
- **pix-9router:** show audio playback state icons (ba882696)
- **pix-9router:** add /stt speech-to-text recording command (d8f7f035)
- **pix-9router:** add persistent model and tts settings (255c4dd5)
- **pix-skills:** add lint-format skill for per-language lint/format via bash (a0551d54)
- **pix-astgrep:** structural search and symbol reads across 26 languages (1d83eab6)
- **pix-diagnostics:** merge pi-lens LSP engine — diagnostics, navigation, dispositions (1d7e1453)

### Fixes

- **pix-fetch:** clarify provider setup status (80f2f80f)
- **pix-fetch:** keep provider secrets in environment (9037cb28)
- **pix-bash:** show five live output lines (dca10162)
- **pix-9router:** honor configured web models (0ecdebd6)
- **pix-models:** persist selected model as default (02e15614)
- **pix-astgrep:** use accent for install prompt (8aa090f8)
- **pix-proc:** adopt kept orphan processes (ba88b3c2)
- **pix-diagnostics:** move lsp state to widget (14fec7f5)
- **pix-9router:** show path for saved speech (8c3dedfc)
- **scripts:** load dev packages from local paths (04a8b59e)
- **pix-diagnostics:** move lsp status to footer (91571d36)
- **pix-footer:** suppress sub-second t/s spike from reasoning lump (314fe12f)
- **pix-subagent:** measure t/s over full generation window (c575a6dc)

## release-20260919-1625

### Features

- **pix-runner:** add proc tool for long-lived process management (9d809d96)

### Fixes

- **pix-gate:** steer a blocked ssh-config read to the ssh info tool (4bf2f4c2)
- **pix-ssh:** force BatchMode on runs without a password so ssh never leaks a tty prompt (9078ff9a)

## release-20260918-1935

### Features

- **pix-prompts:** restate a terse prompt in one line before acting (14e22e78)
- **pix-optimizer,pix-prompts:** adopt ASD-STE100 style (20f6855b)
- **pix-env:** add path param, drop reason from read_env (82fad152)
- **scripts:** link transitive @xynogen dependency closure in dev-link (deb97b13)
- **pix-commands:** /clear also removes $TMPDIR (fea9eed7)
- **pix-search:** fill the file-picker overlay background (1eb86127)
- **pix-gate,pix-nudge:** split guard vs steer — gate guards privileged auth, nudge steers the rest (9bb85a35)
- **pix-subagent:** scale widget linger off shared collapse delay (bb565166)
- **pix-pretty:** wrap long lines in expanded read view instead of clipping (bcd7932c)
- **pix-pretty:** add top rule to transient message slot; route background diagnostics through it (9315dfe8)
- **pix-pretty:** standardize tool result chrome (b8187404)
- **pix-env:** add secure environment reader (f14e8d41)

### Fixes

- **pix-mcp:** add getServerCapabilities/readResource to test mock clients (21f33b4d)
- **pix-mcp:** stop console logs leaking into the TUI (bd4f752a)
- **pix-core:** bump pix-commands pin to ^0.6.6 (6249fc29)
- **pix-gate:** drop duplicate privileged-command warning; single block-reason surface (a0bc2d46)
- **ui:** route background diagnostics to transient widget (10a630d6)
- **pix-pretty:** use neutral password check status (8adbbc86)

## release-20260913-1259

### Features

- **pix-mcp:** allow ephemeral env override at connect time (e216026d)

## release-20260912-1448

### Features

- **pix-ssh:** retry SSH login password 3x like the local-root tool (37e85a61)

## release-20260912-1427

### Features

- **pix-subagent:** ring-buffer retention, per-host reload guard, model ambiguity guard (e3f2fa0a)

## release-20260912-0212

### Features

- **pix-runtime:** LLM-friendly IDs (LFID) + graceful subagent stop (1ab2d2c1)
- **pix-data:** fall back model cost/ctx from registered Pi models (1daa51ea)
- **pix-prompts:** add conversational-context tracking rule to SOP (a8324abd)
- **pix-todo:** batch status updates + delta-only echo (f5471a24)
- **tools:** batch read/grep/find/ls — N targets in one capped call (c8d290b3)
- **pix-skills:** add cicd skill for universal two-stage release pipelines (10234b11)

### Fixes

- **pix-bash:** collapse CR progress frames in output (794095a3)
- **pix-welcome:** clamp banner lines to terminal width (50fbb920)

## release-20260911-2329

### Features

- **pix-mcp:** add direct-tools opt-in toggle to /mcp add panel (3e5e5d3d)

### Fixes

- **pix-ssh:** skip password prompt on NOPASSWD hosts (05718296)

## release-20260910-0014

### Features

- **pix-mcp:** add ctrl+x disconnect to close a server connection in panel (81789674)
- **pix-mcp:** scale connect/tool timeout 3x for slow OAuth round-trips (fe20dd48)
- **pix-mcp:** per-server requestTimeoutFactor + backoff recovery hint (43533b01)
- **pix-mcp:** refresh tools when server metadata changes (b5611e2b)
- **pix-mcp:** simplify server setup and add editing (23f8a068)

### Fixes

- **pix-mcp:** split panel edit/delete footer hint for consistency (b902a04c)
- **pix-mcp:** wire requestTimeoutMs to bound connect + tool-return waits (519c75cd)
- **pix-mcp:** hang-indent wrap tool descriptions in panel (d0698345)
- **pix-mcp:** restart explicit server connections (470c20a4)

## release-20260906-2342

### Features

- **pix-display:** render inline chips for editor + transcript; pix-search emits <path> spans (c3960018)

## release-20260906-0353

### Features

- icons on /pix + /update titles; move icon catalog to pix-runtime (040b8454)
- **pix-pretty,pix-runtime:** embed modal title in the top border (b179be15)
- **pix-pretty:** joinColumns split-pane helper; adopt in pix-ask + pix-search (10b80b14)
- **pix-search:** icons, type colors, header + syntax-highlighted preview (d99810c1)
- **pix-search:** folder picking + live preview pane in @ modal (c22e4f2d)
- **pix-search:** @ opens a file-picker overlay modal (fa5dafad)
- **pix-search:** support spaces in @ query without manual quoting (553fe15d)

### Fixes

- **pix-search:** render after picker insert so @path shows immediately (34b648e1)

## release-20260906-0053

### Features

- **pix-ssh:** add info action for SSH config discovery (e5535374)
- **pix-search:** bundle ripgrep via @vscode/ripgrep; bump fff-node (d35778e4)
- **pix-search:** smarter @ file search with rg + git recency ranking (d2e0f4f8)

### Fixes

- **pix-sudo:** scope sudo_run to local root, disambiguate from ssh_run (317a258d)
- **pix-ssh:** ssh_run schema root type:object + scope to remote (a525533b)

## release-20260904-1521

### Fixes

- **pix-env:** load registry per-cwd and support bash parameter-expansion modifiers (73a4dc72)

## release-20260903-1407

### Fixes

- **pix-ask:** preserve partial answers on questionnaire cancel (5d9b5908)

## release-20260903-1219

### Features

- **pix-pretty:** add shared tool-test harness; fix error-row spacing (f3809608)
- **pix-subagent:** consolidate control tools into agent_control gateway (42d50ffb)

## release-20260902-1124

### Fixes

- **pix-9router:** use ioTimeoutSignal instead of hardcoded 8s refresh timeout (#16) (a07212b8)

## release-20260902-0931

### Features

- **pix-hunk:** add live Hunk diff-review bridge; standardize tool-result framing (703f4e95)

## release-20260831-1720

### Features

- **pix-models:** reload model picker in place (de991ed3)
- **pix-9router:** add refreshModels and non-blocking startup registration (#15) (3470f1c1)

## release-20260829-2216

### Fixes

- **pix-pretty:** dim gate-overlay values; drop RTK always-on prompt (e1d54cf5)

## release-20260829-1558

### Fixes

- **scripts:** improve distro setup UX (a3dbd0a0)

## release-20260828-1251

### Features

- **pix-ssh:** add file transfers (d6c82539)

## release-20260827-2144

### Fixes

- **pix-9router,pix-commands,pix-models:** drop avoidable shell-outs (5c3c6c45)

## release-20260827-1750

### Fixes

- **pix-models:** patch /model for Pi's bundled build layout + release bumps (b8291345)

## release-20260826-0057

### Features

- **pix-graph:** native-TS code knowledge graph with graph tool + skill (154376be)

## release-20260825-1407

### Features

- **pix-todo:** kanban table render + optional ordered sequencing (6c03188e)

## release-20260824-0309

### Features

- **pix-commands:** /btw --ctx and config-scaled widget linger (0dbd1730)

### Fixes

- **pix-pretty:** uncap termW for full-width frames on ultrawide terminals (4281bb50)

## release-20260824-0136

### Features

- **pix-pretty:** render === label === separators as section dividers (11be7eb0)
- **pix-pretty:** regex-aware match highlight, glob highlight, ls file coloring (f7789369)
- **pix-mcp:** migrate to MCP SDK v2 + delete server from panel (6bfef019)

### Fixes

- **pix-tools:** color only tool name in headers, uniform subagent stat tail (825dfc0a)

## release-20260822-2139

### Features

- **pix-core:** enforce public extension boundaries (03fefc72)

### Fixes

- **pix-subagent:** dispose manager state on reload (7898785d)

## release-20260818-1232

### Features

- **pix-runtime:** add configurable modal sizing (1efce1a7)

### Fixes

- **pix-subagent:** separate live row stats (370f1150)

## release-20260817-1609

### Fixes

- **pix-ssh:** clarify Windows shell limitations (d5607f15)

## release-20260817-1022

### Fixes

- **pix-ssh:** resolve SSH config aliases for prompts (75ae4697)

## release-20260813-2352

### Fixes

- **pix-ssh:** never auto-approve privileged commands (6be7b569)

## release-20260813-0903

### Features

- **pix-mcp:** render TOON tool results as JSON (a6a1194c)

## release-20260813-0121

### Features

- **pix-nudge:** nudge bash ssh/sudo toward ssh_run/sudo_run (3af28063)
- **pix-env:** warn on inject popup, honour AFK/YOLO, document scope (5de96ead)

### Fixes

- **pix-gate:** block reads of live .env, allow .env.example (ed40d84c)
- **pix-pretty:** per-line + render-output memo in ViewportText; fix invalidate serving stale output (58554598)

## release-20260812-2141

### Features

- **pix-env:** broker .env secrets to tools via gated $KEY injection (4e7695f3)
- **pix-ssh:** ssh_run — remote command over SSH (key/password auth, ControlMaster reuse, remote sudo) (1fa7c2a6)

### Fixes

- **pix-pretty:** memoize ViewportText render to cut per-frame recompute (5da0fc88)

## release-20260812-2017

### Fixes

- **pretty:** fit tools to Pi viewport (67844eca)

## release-20260811-0635

### Features

- **pix-commands:** add /yolo unattended mode with safety rails (60de0a1e)

## release-20260811-0537

### Features

- **pix-runtime:** notify herdr on blocked agent state (1f3381a5)
- wire agent-state consumers, AFK mode, collapsed-row grammar + version ripple (50e6565f)
- **pix-runtime:** HERDR agent-state coordinator (3e78dbd5)

## release-20260810-1133

### Features

- **pix-pretty:** add dotJoin helper + status-tinted ruleFrame (5ce67a41)

### Fixes

- **pix-mcp:** clarify listed service routing (3407e361)
- **pix-bash, pix-ls, pix-find, pix-grep, pix-sudo:** compact single-line results to one line (d4085950)
- **pix-read, pix-edit, pix-write, pix-ls, pix-find, pix-grep:** collapse thrown tool errors (c8f5e3d3)
- **pix-bash:** correct collapsed error spacing in bash test (3680ea96)
- **pix-bash:** collapse failed command results (#12) (804d65c5)

## release-20260809-2143

### Fixes

- **pix-subagent:** keep running background-agent widget alive across turns (3451851d)
- **pix-pretty:** width-normalize marker glyphs so wide icons keep column alignment (535eb533)
- **pix-mcp:** isolate tests via --isolate, drop per-file spawn runner (2d308c9f)

## release-20260809-0411

### Features

- **pix-skills:** add harden skill for project static-analysis hardening (a9f5052d)

## release-20260809-0241

### Features

- **pix-mcp, pix-runtime:** add MCP server flow and harden compaction (c3441c8f)

### Fixes

- **pix-mcp:** bind OAuth callback to 127.0.0.1; fix stale redirect test (a9eb12a9)
- **pix-mcp:** bind OAuth callback to 127.0.0.1 and auto-complete auth (ac45acdc)
- **pix-models:** use provider contextWindow with modelgrep fallback (a765018b)

## release-20260808-0102

### Fixes

- **pix-core:** defer resume nudge so steer queued during compaction runs first (84ca30b3)

## release-20260807-1302

### Features

- **pix-mcp:** colorize TOON tool results (141882fe)

### Fixes

- **pix-ask:** inject clipboard reader to deflake Ctrl+V test (d5f654b8)

## release-20260807-1043

### Features

- **pix-skills:** add composio-mcp skill (b9fade79)
- **pix-core:** guard compaction resume against loops and in-flight prompts (9cb3f2da)
- **pix-pretty:** shared ruleFrame for consistent tool output framing (cfec5800)
- **pix-pretty:** add formatJson (parse+reindent, wrap, line/char caps) (e648f500)
- **pix-mcp:** syntax-highlight JSON in call args and tool results (fbcef2aa)
- **pix-mcp:** auto-collapse tool results to a summary row + line-cap call args (0708efef)
- **pix-mcp:** cap collapsed tool output at MAX_PREVIEW_LINES with +N note (6bf40b29)

### Fixes

- **pix-mcp:** use shared rule() for result separator (a057b92a)
- **pix-mcp:** stop render/invalidate loop that pinned CPU at 100% (b57a17df)
- **pix-pretty:** bail highlighter to plain on mega-lines (MAX_HL_LINE_CHARS) (3b20c69b)
- **pix-mcp:** highlight truncated JSON previews + shape mega-lines (256c93b0)
- **pix-gate:** stop Object.keys matching as a .key file path (3782f28e)

## release-20260806-1954

### Features

- **pix-pretty:** add status.* icon family; route hardcoded status glyphs through it (e3104b16)
- **pix-commands:** thinking capture + rich /btw widget; extract shared widget-format to pix-pretty (686d7827)

## release-20260805-1555

### Features

- **pix-runtime:** lower compaction floor to 25k, expand minimumTokens picker (6efe1c2e)

## release-20260804-1331

### Features

- **pix-ask:** capture clipboard images via Ctrl+V in freeform editor (81ae0153)
- **pix-ask:** always-available manual input with paste chips (b43f1988)
- **pix-core:** add minimum compaction token floor (6858e08e)
- **pix-core:** custom auto-compaction with own prompt, % trigger, and resume (2fa0b28d)

### Fixes

- override vulnerable transitive dependencies (61da59bb)
- **pix-ask:** resolve paste-image key via KeybindingsManager, not raw byte (a7750c12)
- **pix-ask:** wrap expanded pastes in <paste> boundaries (e108c5ff)
- **pix-runtime:** widen compaction trigger picker to start at 5% (bb5924f3)
- **pix-models:** align cost column to widest cost string (79df056d)
- add missing commas in fetch.ts parameters (0ba9e4e6)
- remove duplicate Type.Number and resolve parse errors (d811492d)
- make 'format' parameter optional in 'fetch' tool (4536ff8d)
- make 'format' parameter optional in 'fetch' tool (e258bfea)

## release-20260803-1445

### Features

- **pix-mcp:** unify oauth in mcp panel (33c92231)

### Fixes

- **pix-models:** simplify picker controls (0e052fd3)
- **pix-display:** normalize late thinking blocks (4b349df4)
- **pix-gate:** ignore jq key selector in path guard (95d49198)

## release-20260803-0042

### Features

- **pix-runtime:** add shared network timeout (526aab2c)

### Fixes

- **repo:** exclude isolated MCP tests from watch mode (564e3e4a)

## release-20260729-1810

### Features

- **pix-core:** respect $SHELL for user ! commands (008eac20)

## release-20260729-1612

### Features

- **pretty:** height-aware modal overlays with pagination, diff tints, countdown urgency (1e83eed1)
- **pix-pretty:** add bounded modal layout primitives (682f1485)

### Fixes

- **pix-pretty:** preserve modal text contrast (37952672)

## release-20260727-1044

### Fixes

- **pretty:** cap permission overlays at terminal height (6589fe28)

## release-20260726-2022

### Fixes

- **pix-runtime:** restore settings frame and rename guardrails (3ae9db2c)

## release-20260726-1934

### Breaking changes

- **pix-runtime:** pix-data becomes pure model-data; runtime owns config (5746d6a4)

### Fixes

- declare @xynogen/pix-runtime dep in pretty/gate/9router/sudo (d33e90cb)

## release-20260726-1810

### Features

- **pix-subagent:** agent_result turns param for last-N-turn retrieval (f232302b)

## release-20260726-1719

### Features

- add pix-runtime shared config layer (642682c7)

### Fixes

- **ci:** restore GitHub-hosted runner (f2b38352)
- **sdk:** support Pi model runtime API (a3fe10b8)
- **tui:** support Kitty keyboard protocol across overlays (0f875932)
- **pix-optimizer:** recognize Kitty-protocol arrow/escape keys in /optimizer overlay (68f2e84f)
- preserve terminal backgrounds in rendered output (8b5e0919)

## release-20260724-1211

### Features

- unify Pix visuals with active theme (7270e8cf)

## release-20260724-1035

### Fixes

- **pix-display:** reset image paste classification (bab54575)

## release-20260724-0228

### Fixes

- **pix-pretty:** make render tests deterministic across concurrent files (29bb9d0c)
- **pix-9router:** handle capabilities nesting from 9router v1 API (6f16f558)

## release-20260724-0128

### Features

- **ci:** add agent-readable static analysis gate (e39b5777)

### Fixes

- **ci:** isolate version guard regression test (cd1c0b40)
- **ci:** only flag packages whose version was bumped (c1b334f9)
- **pix-skills:** refine remote search results (bc2df96d)
- **deps:** patch controllable security advisories (ba2153e0)

## release-20260723-0942

### Fixes

- **skills:** organize remote loader imports (7c043fa7)

## release-20260723-0941

### Features

- **skills:** add remote Skills.sh loading (126894b0)
- **skills:** expand UI design guidance (ee9f2dab)

## release-20260722-1609

### Features

- **pix-mcp:** add token-efficient MCP gateway package (638c8255)

### Fixes

- **pix-themes:** use distinct green for thinkingLow across all themes (0c81348f)
- **pix-display:** keep editor cursor visible in restyleMarkers (#8) (055c3010)
- **btw:** guard card flush against stale/disposed contexts (08168ba2)

## release-20260719-1909

### Fixes

- **pix-display:** preserve code frames across subagents (19d79c3f)

## release-20260719-0320

### Fixes

- **pix-core:** sync bundled package versions (9cf42d0e)

## release-20260719-0316

### Fixes

- **pix-optimizer:** use portable capability checks (d46ab308)
- **pix-display:** simplify code block framing (2481fb4f)

## release-20260719-0132

### Fixes

- **ui:** align compact tool result rows (35fa39ae)
- **pix-todo:** align and accent checklist cards (86d2db40)

## release-20260719-0010

### Features

- **pix-sudo:** compact completed root commands (3940c8d4)
- **pix-subagent:** compact utility tool results (96f49a6c)
- **pix-subagent:** unify terminal agent rows (d3ff5c9e)
- **pix-subagent:** compact terminal notifications (7c2fada4)
- **tools:** collapse structured errors (68a0b4d7)
- **pix-9router:** summarize transcription results (7ba20211)
- **pix-9router:** summarize fetch and search results (0cb0e5b2)
- **pix-9router:** add compact result renderer (a68caf1f)

### Fixes

- **pix-todo:** render immutable expandable results (89bea07f)
- **ui:** restore expanded skill and agent prompts (55c5c8d5)
- **tools:** refresh expanded previews (4a74373e)
- **tools:** reopen collapsed command results (a11cb0e7)
- **pix-data:** restore expanded collapsed cards (abee9f6d)
- **pix-skills:** keep implementation plans local (9f2dbd6d)

## release-20260717-2343

### Fixes

- **pix-pretty:** align collapsed tool rows (c80126a9)

## release-20260717-2333

### Features

- **tools:** unify collapsed result rows (06a7faef)

## release-20260717-1521

### Features

- **pix-display:** frame assistant code blocks (df3244af)

### Fixes

- **skills:** make skill loading deliberate (47b9fc96)

## release-20260717-1113

### Features

- **pix-btw:** add concurrent side questions (f60e7546)

## release-20260716-1424

### Features

- **skills:** improve discovery and resource UX (bcc4eb46)
- **pix-skills:** check skills before tasks (49add864)
- **scripts:** add graph pattern analyzer (f1fc92b5)

### Fixes

- **skills:** truncate full instruction previews (cddffb88)
- **subagent:** enforce isolated delegation defaults (0aee9484)
- **pix-prompts:** offer isolated dependency installs (8948edd4)

## release-20260714-0434

### Fixes

- **subagent:** default thinking effort to medium (8b787f3d)

## release-20260713-2010

### Fixes

- **tools:** guide enum parameter choices (6415eddb)
- **subagent:** clarify agent info choices (5fbdc33b)

## release-20260714-0231

### Features

- **subagent:** add on-demand agent discovery (b1408d29)
- **pix-prompts:** cap injected repo directive files at 16KB (764085ad)

### Fixes

- **tools:** reduce default output volume (48f3440f)

## release-20260713-1538

### Features

- **thinking:** add consistent level controls and colors (4fd0449c)
- **pix-update:** auto-relaunch pi in the same terminal after update (f6e9e4fb)

### Fixes

- **pix-subagent:** deliver bg-agent completion nudge via steer, not followUp (03f09029)

## release-20260713-0359

### Fixes

- **pix-prompts:** stop duplicate project instructions (14209cd3)
- **pix-prompts:** stop double-injecting AGENTS.md + trim SOP (~4k tok/turn) (4ce5254d)

## release-20260713-0331

### Fixes

- **pix-sudo:** retry password validation in overlay (2ea22247)
- **pix-footer:** support current LSP status format (07bd1894)
- **subagent:** show task prompt in agent calls (fcaaebad)

## release-20260710-1513

### Features

- **pix-subagent:** default agents to background (29ccc67d)

## release-20260710-0713

### Fixes

- **ci:** retain bundled npm for provenance (6c6d1f10)

## release-20260710-1406

### Fixes

- **ci:** preserve release tag match pattern (0bd0b8b6)

## release-20260710-1400

### Features

- **ci:** add pre-publish version check to catch stale versions (80491bfb)

### Fixes

- **pix-models:** support current builtin model command (1adccef3)

## release-20260704-2200

### Fixes

- **subagent:** hide foreground agents from widget to avoid duplicate status (6df62e27)

## release-20260704-2136

### Features

- **subagent:** show full context usage, speed, and compact tool count (d92fa645)
- **models:** add fuzzy matching by model family + version digits (d7b32a52)

## release-20260703-1714

### Fixes

- bump pix-core dep ranges for pix-data & pix-pretty, fix icon-persist test (30c946bc)

## release-20260703-1455

### Fixes

- align pix-core dep ranges for pix-pretty and pix-todo (bf5deb55)
- bump pix-subagent version to 0.4.0 to align with pix-core dep range (41e82443)

## release-20260703-1444

### Features

- **todo:** add skip-guard on done and turn-based reminder (71fd41de)
- **subagent:** show context% instead of token count, skip fg widget linger (52d18faa)
- **subagent:** restore foreground/background modes with inline streaming (9e499685)
- **subagent,pretty,footer:** icon catalog for turns/tools/tokens, polymorphic agent_steer stop, SOP project ownership (88d000da)

### Fixes

- **icon-catalog:** use correct nerd font codepoint for tools icon (3ba6e7f7)
- **lint:** eliminate all noNonNullAssertion warnings in test files (6ac6deca)
- **test:** isolate custom-agents tests from global agent dir (ed934f9c)
- **lint:** sort imports in pix-subagent to satisfy biome ci (ff218046)

## release-20260703-1047

### Features

- **subagent:** always run agents in background (aac6b8db)
- **subagent:** add Mentor agent + footer stability + green tick (0cb402db)

### Fixes

- **install:** render ANSI bold escapes in section headers (6f926ba6)

## release-20260703-0919

### Fixes

- pin remaining bare * deps + add dependency hygiene test (55115c70)
- replace workspace:* and bare * deps with proper semver ranges (12a9010a)

## release-20260702-1526

### Features

- **pix-subagent:** fix bugs, harden guardrails, improve test coverage (5472c307)

### Fixes

- **deps:** use workspace:* for pix-data to resolve subpath exports in CI (5d45b5b6)
- **pix-data:** add subpath type mappings for collapse and pix-config (941edcdf)
- **pix-subagent:** guard array index for strict TS noUncheckedIndexedAccess (5c69ee5b)
- **pix-prompts:** add no-self-censorship directive to SOP (c6cfb8cb)

## release-20260702-0921

### Features

- **pix-prompts:** add writing voice rules to SOP (4ac141dd)
- **pix-data:** unified pix.json config + auto-collapse for all tools (a9423493)

### Fixes

- **pix-subagent:** compact status line to icon + count (37b908c3)

## release-20260701-1557

### Fixes

- **pix-9router:** validate output_file path before writing (0a76a5f4)

## release-20260701-1547

### Features

- **pix-9router:** add output_file param to transcribe tool (2357c36e)

## release-20260701-1513

### Features

- **pix-skills:** add human skill — AI writing humanizer (05adf590)

## release-20260630-1711

### Features

- **pix-subagent:** add agent icon to subagent status bar via pix-pretty catalog (fd8a54ea)

## release-20260630-1556

### Fixes

- **pix-subagent:** use streaming-only duration for t/s and fix paren color in token display (b2c54d4f)
- ***:** noUncheckedIndexedAccess — eliminate as-casts with at<T>, guards, and ?? fallbacks (6690369a)

## release-20260630-1502

### Fixes

- ***:** replace noAssignInExpressions patterns and noBannedTypes violations (31add7e9)

## release-20260629-1746

### Features

- **scripts:** support per-package filtering in dev-link.sh (0f274fdc)

### Fixes

- **pix-pretty:** pin pix-pretty ^1.7.9 across consumers; feat(pix-skills): off-context skills by default (7d33fc19)

## release-20260626-2250

### Fixes

- **publish:** fetch tags in Publish workflow so the release tag is discoverable (bf30d1f4)
- **publish-all:** dry-run output no longer claims packages were published (59e10340)

## release-20260626-2239

### Features

- **pix-pretty:** semantic icon catalog with nerd/unicode/ascii modes (102dd808)

## release-20260626-1526

### Features

- **pix-optimizer:** add unicode/ascii icon fallbacks + /optimizer toggle (e7caa479)

### Fixes

- **pix-prompts:** host-aware dedup + rename AGENT.md to SOP.md (9915f129)

## release-20260625-2118

### Fixes

- **pix-subagent:** agent name color + turn glyph (903a5c8c)
- correct stale doc-comments that contradict actual code behavior (d0c2a7df)

## release-20260625-1453

### Fixes

- **pix-subagent:** decouple model from subagent_type — caller model always wins (4c8bef3f)

## release-20260625-0800

### Features

- **pix-data:** add benchlm.ai fallback when modelgrep benchmarks are null (d83c4f3b)

### Fixes

- **pix-models:** sink off-catalog models below benched-but-unscored in /models picker (e65e5f7e)

## release-20260624-1715

### Fixes

- **pix-data:** drop dead benchmarked=1 filter that emptied the model catalog (7d166762)

## release-20260624-1705

### Features

- **pix-display:** wrap expanded pastes in <paste> boundaries (2f7d3ef3)

## release-20260624-0818

### Fixes

- **pix-optimizer:** persist tool state to disk across sessions (ecd41a08)

## release-20260624-0429

### Features

- **pix-sudo:** auto-deny root prompt after 60s idle (dead-man's switch) (a9fcc8b3)
- **pix-pretty:** restore overlay auto-deny timer as dead-man's switch (73466700)

## release-20260624-0400

### Features

- **pix-skills:** add auto-load environment skill (3d06ae4c)
- **pix-sudo:** render pix-bash-style framed output (1519ef40)
- **pix-gate:** merge path + command concerns into one dialog (101e9623)

### Fixes

- **pix-pretty:** wrap long overlay title/body instead of truncating (836566c4)

## release-20260623-1646

### Fixes

- **pix-models:** color rank by bench score, matching ⚡score scale (a4fa9089)

## release-20260623-1603

### Fixes

- **pix-skills:** fix handoff skill detection — use bash tool with literal path, not shell command block (7764d0b0)

## release-20260623-1543

### Fixes

- **pix-footer:** color lightning bolt same as bench score, green cost string (69b54562)
- **pix-gate:** shorten block reason message for model clarity (dbe9dc1b)

## release-20260623-1245

### Features

- **pix-gate:** add path protection with tiered dialogs (block/warn/info), prompt-only bash gate (4c203112)

### Fixes

- **pix-pretty:** remove timeout from gate-overlay, dialog waits indefinitely (b463df10)

## release-20260623-1100

### Fixes

- **pix-data:** add benchScoreColor helper (score→color mapping) (65430fd1)

## release-20260623-0902

### Fixes

- **pix-ask:** inline modal-frame to fix Node CJS subpath resolve (ac1cc8c7)

## release-20260623-0154

### Features

- **pix-ask:** floating modal, solid bg, radio/checkbox glyphs, remove chat sentinel (d8cf42f8)

## release-20260623-0147

### Fixes

- **pix-ask:** floating modal overlay, solid bg, radio/checkbox glyphs, esc-back, no numbers (07da2ca0)

## release-20260623-0102

### Fixes

- **pix-optimizer:** stop auto-prefixing find with rtk (167be3fe)

## release-20260623-0029

### Features

- **pix-data:** swap to modelgrep single source with calibrated coding score (4dfb4431)

## release-20260622-1309

### Fixes

- **pix-todo:** cascade-close earlier items when opening a later one (5457c00d)
- **pix-subagent:** unify on typebox v1 (drop @sinclair/typebox 0.34) (651d7b39)

## release-20260622-1053

### Fixes

- **pretty:** hatch all filler rows in split diff, not just empty sides (3413b054)

## release-20260622-1031

### Features

- **update:** add confirm + progress overlays to self-update flow (c1de1664)
- **sudo:** persist PAM ticket across calls, share gate-overlay dialog (14338c72)
- **pretty:** add shared gate-overlay permission dialog (0c9337e7)

### Fixes

- **pretty:** add confirm + progress overlay sources for exported paths (110bf0eb)
- **scripts:** exclude pix-update from uninstall sweep (ffa4803f)

## release-20260622-0842

### Fixes

- **pix-optimizer:** drop curl/wget from RTK auto-wrap (dee9b194)

## release-20260622-0837

### Fixes

- **pix-core:** register pix-data to warm benchlm/models.dev cache (fbcb60bc)

## release-20260622-0824

### Fixes

- **pix-display:** strip cursor ANSI codes before marker matching, add to pix-core (8e0de1fa)

## release-20260621-0419

### Features

- **pix-display:** new package — paste chip rendering + thinking block display (2c35d048)

## release-20260621-0402

### Features

- **pix-todo:** bump 0.1.5 → 0.1.6 (5f7aa52a)
- **pix-subagent:** show ctx%/t/s + one-line widget, fix spinner freeze (05a7bfab)

## release-20260621-0318

### Fixes

- **pix-welcome:** drop +N ext suffix from Tools line (25fef3b4)
- **pix-subagent:** drop running inline render, linger finished widget 5s then auto-drop (2ccb44ed)

## release-20260621-0250

### Fixes

- **pix-subagent:** tick finished-age on turn_start not tool_execution_start; default foreground in prompt (cc146c78)

## release-20260621-0240

### Features

- **pix-core:** add pix-subagent as core member (38b6246c)

### Fixes

- **pix-footer:** avoid stale ctx in setInterval git poller (58efeafb)

## release-20260621-0231

### Features

- **pix-subagent:** extension entry wiring (3 tools, widget, lifecycle) (be8cebd1)
- **pix-subagent:** widget + notification with model shown inline (c799aea2)
- **pix-subagent:** the 3 tools (agent/agent_result/agent_steer) with always-on model label (24040e11)
- **pix-subagent:** port agent-manager (trim worktree) (87091bb3)
- **pix-subagent:** port agent-runner (trim worktree/memory, add allowed_tools seam) (d5bc0234)
- **pix-subagent:** port prompts/invocation/model-resolver + test (9fa2a9a2)
- **pix-subagent:** port custom-agents loader + test (c26a14ee)
- **pix-subagent:** port agent registry + tests (85087654)
- **pix-subagent:** port leaf modules (usage/env/context/types) (f18a562f)

### Fixes

- add @xynogen/pix-gate/lib path mapping for tsc (86429837)

## release-20260621-0024

### Features

- **pix-optimizer:** add ponytail lazy-dev mode as 4th /opt tool (da2bd3ea)

### Fixes

- **pix-nudge:** warn instead of block on bash tool nudges (d7994075)

## release-20260620-2346

### Features

- **pix-skills:** pre-populate commit Phase 1 with live git status/diff directives (db7a2a37)

## release-20260620-2328

### Features

- **pix-commands:** remove /diff command in favor of pix-skills diff skill (dcca3aa3)
- **pix-skills:** add !`cmd` directive interpolation gated by pix-gate (auto-deny, no prompt) (5a43d29a)

## release-20260620-2056

### Features

- **pix-prompts:** route irreversible-action confirmation through ask_user (17580d99)

## release-20260620-2054

### Fixes

- **pix-update:** parallelize install-method probes and update steps (5683521f)

## release-20260620-1650

### Features

- **pix-skills:** add subagent parallel-delegate skill (38ba2b47)

### Fixes

- **once:** per-instance WeakMap guard for standalone tool packages (c655c3b7)
- **once:** per-instance dedup via WeakMap keyed on pi — fixes /new /resume /fork /reload rehydration (6c01924f)

## release-20260619-2129

### Features

- **pix-skills:** make all skills model-invocable, refresh README table (2c228779)

## release-20260619-1104

### Fixes

- **pix-welcome:** show skills count from fs scan, not before_agent_start (ddb5147d)

## release-20260619-1026

### Fixes

- **pix-optimizer:** make jq/toon probe lazy — warn on first JSON-relevant prompt (9559282c)
- **pix-optimizer:** remove duplicate rtk warn from tool_call, session_start is enough (35f6efda)
- **pix-optimizer:** notify rtk missing at session_start not lazily on tool_call (7de1d189)
- **pix-optimizer:** probe jq+toon at session_start, notify once if missing (795c4ea9)

## release-20260619-1010

### Fixes

- **pix-skills:** register resources_discover handler so Pi loads bundled skills (7ba9bde5)

## release-20260619-0915

### Features

- **pix-skills:** add notion retrieval skill (c5da5d93)

## release-20260619-0057

### Features

- **pix-themes:** add 5 dark themes (eb8e75f0)

## release-20260618-2111

### Fixes

- **pix-update:** update pix extensions via canonical install.sh (b81af256)
- **pix-tools:** guard tool registration with once() to dedupe core+standalone installs (1a3c48ff)

## release-20260618-2020

### Features

- **pix-core:** bundle tool suite + optimizer + gate into core (071eee9a)

## release-20260618-1741

### Features

- **pix-core:** activate members as real meta-package with dedupe guard (d511d2f3)

## release-20260618-1707

### Features

- **pix-gate:** new package — permission gate for dangerous bash commands (e2b94019)

### Fixes

- **docs:** fix remaining stale content found by audit agent (28c5c324)
- **docs:** update stale READMEs for pix-core, pix-pretty, pix-skills (745f3b52)
- **docs:** remove stale 'Also included in pix-core' notes from non-core packages (27a4127b)
- **install:** explicitly list pix-core sub-packages (3fc02c17)
- **publish-all:** replace login retry with clear automation token instructions on EOTP (1b215cf7)
- **publish-all:** auto npm login on EOTP/401, retry publish after re-auth (9d66e459)
- decode Buffer stderr/stdout in publish-all, show dry-run output (f3761734)

## release-20260618-1159

### Features

- **pix-sudo:** inline impl from pix-sudo-run, drop wrapper package (a3e9b097)
- **pix-commands:** upgrade /diff to TL;DR + per-file what/why/counts + impact (6dc65d68)
- **pix-core:** extract monolith into focused sub-packages (26bc07b5)
- **pix-skills:** add graphify Step 7 — hyperedge hull visibility toggle (06c10876)
- **dev-link.sh:** auto-register pi.extensions packages in settings.json on link/unlink (f8dca747)
- extract sudo_run tool into standalone package (ee943c28)
- **pix-toolbox:** extract toolbox tool into standalone package (6cea0f14)
- **pix-ask:** extract ask tool into standalone package (50e97c2d)
- **pix-todo:** extract todo tool into standalone package (a9937a72)
- **pix-ls:** extract ls tool into standalone package (a35ab802)
- **pix-grep:** extract grep tool into standalone package (1f3d4011)
- **pix-find:** extract find tool into standalone package (8b970c36)
- **pix-edit:** extract edit tool into standalone package (0fc4047f)
- **pix-write:** extract write tool into standalone package (aed90e67)
- **pix-read:** extract read tool into standalone package (c58b0147)
- **pix-bash:** extract bash tool into standalone package (a4581663)
- **pix-sudo:** add sudo_run tool with interactive PAM password overlay (ac41be8f)

### Fixes

- **install:** remove sub-packages from PIX_PACKAGES, load via pix-core dep graph (f10090c4)
- **publish-all:** treat EPUBLISHCONFLICT as skip, not failure (dc0e7d17)
- **pix-welcome:** replace .ai/ gitignore rule with .pi/, keep graphify-out/ (1c78e144)
- **pix-ask:** remove dead renderLayout Container path, keep render() as sole TUI path (97294463)
- **pix-ask:** remove dead single-select-layout duplicates (5030e95a)
- remove pi.extensions from shim package to prevent duplicate tool registration (c5619224)
- **pix-bash/read/write/edit/find/grep/ls:** remove pi.extensions — lib packages, not standalone extensions (4718414c)

## release-20260615-1721

### Features

- **pix-core:** show thinking level in footer when off (1d0fc61f)

## release-20260615-1528

### Features

- **pix-skills:** harden agent directives with mechanical triggers (66fb9e76)

## release-20260615-1523

### Fixes

- **pix-pretty:** add trailing space after text paste chips (8d608c37)

## release-20260615-1408

### Features

- **pix-pretty:** restyle paste chips with icons, compact numbers, and auto-space (d2fe5723)

### Fixes

- **pix-core:** inject capability nudge as system prompt (8fa06acb)

## release-20260614-1327

### Fixes

- **pix-core:** remove /toolbox from nudge, fire reminder every 10 turns (7629c842)
- **pix-core:** robust slash-commands.js resolution + live model in welcome (e37eee41)

## release-20260614-1210

### Fixes

- **pix-core:** remove duplicate read_skills registration (a19fb930)

## release-0.2.0

### Features

- **pix-core:** simplify diff command set (769c14ba)

## release-2026-06-12

### Features

- **scripts:** add self-contained pix-mono installer (fb4f3dd6)
- **pix-skills:** add graphify skill (3bf3134a)
- **pix-core:** self-heal removal of built-in /model command (75b4e7d7)
- **pix-core:** color-coded todo render with highlighted active task (3556dd42)
- **pix-pretty:** dim line-capped previews for search tools with grep keyword highlight (37ff3d49)
- **nudge:** frame orientation block as non-actionable (78662e93)
- **skills:** also discover skills from ~/.pi/agent/skills (593f6bd2)
- **nudge:** add graphify hint to orientation and per-turn reminder (906db2d2)
- **core:** inject AGENT.md into system prompt via before_agent_start (aa5b8a2d)
- **pix-skills:** add package with read_skill tool and skills bundle (58793a02)
- **pix-pretty/edit:** show full split diff on edit tool result (26cb1da8)
- **ask:** add left/right arrow navigation between questions (0e21f0e1)
- **pix-9router:** render fetch/search output dimmed (402f8d79)
- **pix-pretty:** render leaked reasoning blocks live during streaming (f8c45dfd)
- pix monorepo — 6 Pi extension packages under bun workspaces (b31a597a)

### Fixes

- **pix-pretty:** organize imports in ls.ts to satisfy CI gate (112c247d)
- **pix-pretty:** highlight grep matches in green instead of yellow (7ced491f)
- **pix-skills:** compact colored read_skills render and correct list parsing (fb8738c2)
- **pix-pretty:** unify termW source and bake tool framing at full width (47eb9be4)
- **pix-pretty:** clamp bash tool render on small screens (0ee74580)
- **pix-pretty:** compact multiline bash output preview (00342601)
- **nudge:** replace fake toolbox() with skill() + /toolbox slash cmd (b3170616)
- **pix-pretty:** resolve terminal width via tty ioctl fallback (4bdeeb0e)
- **pix-pretty:** re-render diffs on terminal resize (3f9178ec)
- **pix-pretty/diff-render:** gap-free gutter via bg-continuous segments (a2f8b497)
- **pix-9router:** reduce default preview cap from 40 to 32 lines (3abe104f)
- **pix-9router:** format search/fetch tool output as clean markdown (551c4ec5)
- **pix-core:** restore ask.ts fields removed by biome unsafe autofix (eaeab047)
