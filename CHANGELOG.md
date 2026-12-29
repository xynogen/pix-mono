<!-- markdownlint-disable MD013 MD024 MD033 -->

# Changelog

## 29 Dec 2026 · 10:42

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20261229-1042">release-20261229-1042</a></sub>

### Breaking changes

- **env** — Load read values into process env and require ${KEY} refs ([`0ab03b46`](https://github.com/xynogen/pix-mono/commit/0ab03b46))
- Audit cleanup of dead code, duplicates and public surface ([`3b7d551b`](https://github.com/xynogen/pix-mono/commit/3b7d551b))
  <br>@xynogen/pix-pretty removes public exports: BG_ERROR, resolveBaseBackground, frameToolSection, sectionFrame, loadIconMode, saveIconMode, trimToUndefined and the types BundledTheme, ImageProtocol, UpstreamEditToolInput, UpstreamWriteToolInput, RenderDetails and PiPrettyDeps. RST and BG_BASE are now const.

### Features

- **ask** — Hide and show the questionnaire with alt+h ([`0bb57ae3`](https://github.com/xynogen/pix-mono/commit/0bb57ae3))
- **core** — Make plan mode work in RPC clients ([`6abb2442`](https://github.com/xynogen/pix-mono/commit/6abb2442))
- **env** — Add ask action to prompt the user for a value ([`535d1d9f`](https://github.com/xynogen/pix-mono/commit/535d1d9f))
- **gate** — Opt into client password entry outside the TUI ([`359acde4`](https://github.com/xynogen/pix-mono/commit/359acde4))
- **gate** — Deny dangerous commands in AFK and guard shell paths without a UI ([`7382cf4a`](https://github.com/xynogen/pix-mono/commit/7382cf4a))
- **nudge** — Skip the ls, grep and find nudges in RPC clients ([`4cfb0175`](https://github.com/xynogen/pix-mono/commit/4cfb0175))
- **nudge** — Show tool and loop nudges in RPC clients ([`ef68ada2`](https://github.com/xynogen/pix-mono/commit/ef68ada2))
- **pretty** — Color RPC permission prompts by severity ([`8d1d8547`](https://github.com/xynogen/pix-mono/commit/8d1d8547))
- **pretty** — Type RPC passwords in the client and format prompts as markdown ([`24749063`](https://github.com/xynogen/pix-mono/commit/24749063))
- **pretty** — Add resultCardRenderer and makeErrorResult ([`9a4c1354`](https://github.com/xynogen/pix-mono/commit/9a4c1354))
- **proc** — Add restart action ([`b1829fba`](https://github.com/xynogen/pix-mono/commit/b1829fba))
- **prompts** — Give RPC replies colored sections and allow shell listing ([`8ef311b3`](https://github.com/xynogen/pix-mono/commit/8ef311b3))
- **voice** — Accept a per-call 9router model on speak and transcribe ([`59a97971`](https://github.com/xynogen/pix-mono/commit/59a97971))
- **web** — Accept a per-call 9router model on search and fetch ([`02997712`](https://github.com/xynogen/pix-mono/commit/02997712))
- Register terminal-only features only outside RPC hosts ([`460a5152`](https://github.com/xynogen/pix-mono/commit/460a5152))

### Fixes

- **9router** — Request usage in streamed responses ([`aa539a91`](https://github.com/xynogen/pix-mono/commit/aa539a91))
- **9router** — Declare thinking levels from router thinking_levels ([`191e220a`](https://github.com/xynogen/pix-mono/commit/191e220a))
- **ask** — Explain missing text input and panels outside the TUI ([`20e30eee`](https://github.com/xynogen/pix-mono/commit/20e30eee))
- **ask** — Offer one single-select question outside the TUI ([`a398c800`](https://github.com/xynogen/pix-mono/commit/a398c800))
- **ask** — Use select dialogs outside the TUI ([`7a7087d3`](https://github.com/xynogen/pix-mono/commit/7a7087d3))
- **data** — Cache the model lookup indexes ([`fc6e3e05`](https://github.com/xynogen/pix-mono/commit/fc6e3e05))
- **display** — Keep Kitty image payloads out of Markdown source ([`a8d820f7`](https://github.com/xynogen/pix-mono/commit/a8d820f7))
- **edit** — Use file paths exactly as written ([`2fdcc882`](https://github.com/xynogen/pix-mono/commit/2fdcc882))
- **footer** — Reset the speed figures when a session is replaced ([`5bfaa5ab`](https://github.com/xynogen/pix-mono/commit/5bfaa5ab))
- **gate** — Do not read a grep search regex as a Windows path ([`842f44b0`](https://github.com/xynogen/pix-mono/commit/842f44b0))
- **gate** — Enter passwords in a desktop dialog outside the TUI ([`a9b5fd20`](https://github.com/xynogen/pix-mono/commit/a9b5fd20))
- **gate** — Ask permission through select dialogs outside the TUI ([`98e33692`](https://github.com/xynogen/pix-mono/commit/98e33692))
- **gate** — Decide every protected path and close cancelled dialogs ([`081fc83b`](https://github.com/xynogen/pix-mono/commit/081fc83b))
- **gate** — Block dangerous shell commands without a UI ([`24a31ee9`](https://github.com/xynogen/pix-mono/commit/24a31ee9))
- **mcp** — Do not revive a replaced session ([`9b2825b5`](https://github.com/xynogen/pix-mono/commit/9b2825b5))
- **mcp** — Use one connect path and report cancelled calls ([`e1bc3288`](https://github.com/xynogen/pix-mono/commit/e1bc3288))
- **mcp** — Mark failed results as errors by default ([`5bc58cee`](https://github.com/xynogen/pix-mono/commit/5bc58cee))
- **mcp** — Ask before dropping unsaved tool changes ([`ad965d68`](https://github.com/xynogen/pix-mono/commit/ad965d68))
- **plan** — Run /plan through arguments and select dialogs outside the TUI ([`d9e57bf4`](https://github.com/xynogen/pix-mono/commit/d9e57bf4))
- **pretty** — Report a password that never arrives in RPC clients ([`82e52055`](https://github.com/xynogen/pix-mono/commit/82e52055))
- **pretty** — No timer on permission prompts in RPC hosts ([`68698d41`](https://github.com/xynogen/pix-mono/commit/68698d41))
- **proc** — Do not block RPC startup on the orphan dialog ([`26fad9e6`](https://github.com/xynogen/pix-mono/commit/26fad9e6))
- **prompts** — Tell non-TUI hosts not to write directives, also from skills ([`a7904848`](https://github.com/xynogen/pix-mono/commit/a7904848))
- **prompts** — Send display directives only to the TUI ([`ff0247d1`](https://github.com/xynogen/pix-mono/commit/ff0247d1))
- **ssh** — Re-prompt on a wrong remote sudo password ([`7052892c`](https://github.com/xynogen/pix-mono/commit/7052892c))
- **subagent** — Release the session when startup fails ([`8d4a8344`](https://github.com/xynogen/pix-mono/commit/8d4a8344))
- **subagent** — Enforce allowed_tools and report failures ([`528b66f0`](https://github.com/xynogen/pix-mono/commit/528b66f0))
- **test** — Keep test temp files in the sandbox and remove it after each file ([`edc6f0b5`](https://github.com/xynogen/pix-mono/commit/edc6f0b5))
- Close the RPC gaps in notices, MCP UI and hints ([`bc71dadb`](https://github.com/xynogen/pix-mono/commit/bc71dadb))
- Cancel open dialogs with the request that opened them ([`fc0b0308`](https://github.com/xynogen/pix-mono/commit/fc0b0308))
- Show the whole request on approval prompts ([`b2f9e4af`](https://github.com/xynogen/pix-mono/commit/b2f9e4af))
- Handle RPC hosts: warnings, expired prompts, mode notices and TUI-only texts ([`9b32c892`](https://github.com/xynogen/pix-mono/commit/9b32c892))
- Disable TUI-only features outside the TUI ([`4f945953`](https://github.com/xynogen/pix-mono/commit/4f945953))
- Sanitize terminal output in one place and gate shell-fed text ([`d5e289a5`](https://github.com/xynogen/pix-mono/commit/d5e289a5))
- Resolve audit defects in runtime, tools, gate and panels ([`fef3daf3`](https://github.com/xynogen/pix-mono/commit/fef3daf3))

---

## 16 Dec 2026 · 17:02

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20261216-1702">release-20261216-1702</a></sub>

### Fixes

- **core** — Prevent thinking level changes while drafting ([`74128e6c`](https://github.com/xynogen/pix-mono/commit/74128e6c))
- **ssh** — Only treat rejected credentials as auth failure in login probes ([`bcbd9312`](https://github.com/xynogen/pix-mono/commit/bcbd9312))

---

## 10 Dec 2026 · 09:07

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20261210-0907">release-20261210-0907</a></sub>

### Features

- **proc** — Interactive PTY mode with send and screen actions ([`036dfc70`](https://github.com/xynogen/pix-mono/commit/036dfc70))
- **skills** — Freecad skill keeps the helper library in lib/helper ([`ad7da14f`](https://github.com/xynogen/pix-mono/commit/ad7da14f))
- **skills** — Sync freecad skill with the template ([`824b3d01`](https://github.com/xynogen/pix-mono/commit/824b3d01))
- **skills** — Freecad skill notes CalVer versioning and scopes the ShapeFix claim ([`6f5e33ae`](https://github.com/xynogen/pix-mono/commit/6f5e33ae))
- **skills** — Expand freecad skill with API pitfalls, availability checks and template architecture ([`68ca4e67`](https://github.com/xynogen/pix-mono/commit/68ca4e67))

### Fixes

- **codemode** — Skill describes the codemode prompt section, api() lookup and tool name matching of pi 1.9.0 ([`c1ddb4db`](https://github.com/xynogen/pix-mono/commit/c1ddb4db))
- **proc** — Run on Windows and add common keys ([`69a104fa`](https://github.com/xynogen/pix-mono/commit/69a104fa))

---

## 8 Dec 2026 · 10:30

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20261208-1030">release-20261208-1030</a></sub>

### Features

- **display,pix-pretty** — Copy button uses the icon catalog and sits next to the language ([`e6fafe37`](https://github.com/xynogen/pix-mono/commit/e6fafe37))

---

## 8 Dec 2026 · 09:09

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20261208-0909">release-20261208-0909</a></sub>

### Features

- **pretty,pix-ssh,pix-sudo** — Render ssh/sudo read/write/edit like the file tools ([`45168293`](https://github.com/xynogen/pix-mono/commit/45168293))

---

## 6 Dec 2026 · 23:35

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20261206-2335">release-20261206-2335</a></sub>

### Features

- **optimizer,pix-runtime** — Add ste mode with three levels ([`cebe88f7`](https://github.com/xynogen/pix-mono/commit/cebe88f7))

### Fixes

- **optimizer** — Link workspace pix-runtime so ste icon and setting resolve ([`9a3c28fa`](https://github.com/xynogen/pix-mono/commit/9a3c28fa))

---

## 4 Dec 2026 · 15:56

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20261204-1556">release-20261204-1556</a></sub>

### Features

- **core** — Continue /loop on every stop until the model writes ::loop[done] ([`cde3b63b`](https://github.com/xynogen/pix-mono/commit/cde3b63b))
- **core** — Render /loop as one row with an ordered status widget ([`c709a404`](https://github.com/xynogen/pix-mono/commit/c709a404))
- **core** — Show /loop status with a loop icon ([`735967e6`](https://github.com/xynogen/pix-mono/commit/735967e6))
- **core** — Add opt-in task continuation with /loop ([`c8218c22`](https://github.com/xynogen/pix-mono/commit/c8218c22))

### Fixes

- **core** — Record why /loop ended and stop warning on a clean finish ([`fdef98dc`](https://github.com/xynogen/pix-mono/commit/fdef98dc))

---

## 4 Dec 2026 · 10:36

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20261204-1036">release-20261204-1036</a></sub>

### Features

- **mcp** — Honour Pi mcp.json protocol pin for MCP 2026-07-28 ([`0a98e1a0`](https://github.com/xynogen/pix-mono/commit/0a98e1a0))

### Fixes

- **subagent** — Count sub-agent spend in the session cost ([`e372eccb`](https://github.com/xynogen/pix-mono/commit/e372eccb))

---

## 1 Dec 2026 · 17:53

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20261201-1753">release-20261201-1753</a></sub>

### Fixes

- **deps** — Override cross-spawn to 7.1.2 ([`ca3f6b97`](https://github.com/xynogen/pix-mono/commit/ca3f6b97))
- **sudo** — Remember the validated password for 30 min ([`89b6a49a`](https://github.com/xynogen/pix-mono/commit/89b6a49a))

---

## 30 Nov 2026 · 18:58

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20261130-1858">release-20261130-1858</a></sub>

### Features

- **prompts** — Point models at root file actions and rerun timed-out calls ([`ab57fbea`](https://github.com/xynogen/pix-mono/commit/ab57fbea))
- Root-owned file read, write and edit for sudo_run and ssh_run ([`a614c540`](https://github.com/xynogen/pix-mono/commit/a614c540))

### Fixes

- **pretty** — Keep wrapped call titles and status rows in the body column ([`71944330`](https://github.com/xynogen/pix-mono/commit/71944330))
- **pretty** — Indent file and diff frames into the body column ([`3aae367c`](https://github.com/xynogen/pix-mono/commit/3aae367c))

---

## 30 Nov 2026 · 16:52

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20261130-1652">release-20261130-1652</a></sub>

### Features

- **9router** — Forward Pi image aspect ratio to 9Router ([`363a5b53`](https://github.com/xynogen/pix-mono/commit/363a5b53))
- **display** — Size images by width percentage ([`cca5fc28`](https://github.com/xynogen/pix-mono/commit/cca5fc28))
- **display** — Frame images and render them in table cells ([`2c72af70`](https://github.com/xynogen/pix-mono/commit/2c72af70))
- **pretty** — Share the command result card frame ([`15f4ab9a`](https://github.com/xynogen/pix-mono/commit/15f4ab9a))

### Fixes

- **display** — Clear Kitty images when Pi quits ([`a5be1df1`](https://github.com/xynogen/pix-mono/commit/a5be1df1))
- **gate** — Classify Bash commands from the parsed AST ([`55439498`](https://github.com/xynogen/pix-mono/commit/55439498))

---

## 29 Nov 2026 · 11:43

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20261129-1143">release-20261129-1143</a></sub>

### Features

- **proc** — Stop processes another session started ([`1f52b59e`](https://github.com/xynogen/pix-mono/commit/1f52b59e))
- **skills** — Add freecad skill ([`19d3b443`](https://github.com/xynogen/pix-mono/commit/19d3b443))
- Show each widget row's id before its dim detail ([`6e499add`](https://github.com/xynogen/pix-mono/commit/6e499add))

---

## 29 Nov 2026 · 04:31

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20261129-0431">release-20261129-0431</a></sub>

### Features

- **display** — Fold a code block from anywhere on its header ([`46bb8f01`](https://github.com/xynogen/pix-mono/commit/46bb8f01))
- **pretty** — Own the tool-result body column ([`5a44e811`](https://github.com/xynogen/pix-mono/commit/5a44e811))

---

## 28 Nov 2026 · 18:42

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20261128-1842">release-20261128-1842</a></sub>

### Features

- **display** — Show sortable table header arrows ([`66c55cc2`](https://github.com/xynogen/pix-mono/commit/66c55cc2))

---

## 28 Nov 2026 · 18:10

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20261128-1810">release-20261128-1810</a></sub>

### Features

- **display** — Number framed code lines ([`1c23e280`](https://github.com/xynogen/pix-mono/commit/1c23e280))
- **display** — Fold a code block from its frame arrow ([`7ede4dc8`](https://github.com/xynogen/pix-mono/commit/7ede4dc8))
- **display** — Copy a code block from its frame header ([`84d2f269`](https://github.com/xynogen/pix-mono/commit/84d2f269))

---

## 28 Nov 2026 · 14:20

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20261128-1420">release-20261128-1420</a></sub>

### Fixes

- **prompts** — Track the work, not keywords ([`5ada9b60`](https://github.com/xynogen/pix-mono/commit/5ada9b60))

---

## 28 Nov 2026 · 13:18

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20261128-1318">release-20261128-1318</a></sub>

### Features

- **9router** — Register and generate image models ([`ebec6031`](https://github.com/xynogen/pix-mono/commit/ebec6031))

---

## 27 Nov 2026 · 20:36

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20261127-2036">release-20261127-2036</a></sub>

### Features

- **display** — Sort tables by clicking column headers ([`e88dd384`](https://github.com/xynogen/pix-mono/commit/e88dd384))
- **display** — Render clickable fold directives ([`590fd496`](https://github.com/xynogen/pix-mono/commit/590fd496))

### Fixes

- **display** — Enlarge link badge click target ([`6ea92848`](https://github.com/xynogen/pix-mono/commit/6ea92848))

---

## 27 Nov 2026 · 11:20

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20261127-1120">release-20261127-1120</a></sub>

### Features

- **core** — Keep read_skills always on instead of deferred ([`8d23d2db`](https://github.com/xynogen/pix-mono/commit/8d23d2db))
- **nudge** — Name on-demand skills in the first-turn orientation ([`16863c6f`](https://github.com/xynogen/pix-mono/commit/16863c6f))

---

## 27 Nov 2026 · 10:42

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20261127-1042">release-20261127-1042</a></sub>

### Features

- **pix** — One search look for /pix lists; columns and priority colors ([`eda35834`](https://github.com/xynogen/pix-mono/commit/eda35834))

### Fixes

- **9router** — Separate adjacent user turns so 9router does not glue their text ([`3eb36f9c`](https://github.com/xynogen/pix-mono/commit/3eb36f9c))
- **display** — Downscale images to their cells before sending them ([`61410089`](https://github.com/xynogen/pix-mono/commit/61410089))

---

## 27 Nov 2026 · 04:08

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20261127-0408">release-20261127-0408</a></sub>

### Features

- **core** — Let /pix extensions turn pix-gate off, with a warning in the prompt ([`b16f9e77`](https://github.com/xynogen/pix-mono/commit/b16f9e77))
- **display** — Frame Mermaid diagrams like display math ([`cff125ac`](https://github.com/xynogen/pix-mono/commit/cff125ac))
- /pix Extensions panel, standard sub-tabs and keys ([`bdf9ad4f`](https://github.com/xynogen/pix-mono/commit/bdf9ad4f))
- Render /btw and /agent cards with the main display pipeline ([`b058427e`](https://github.com/xynogen/pix-mono/commit/b058427e))

### Fixes

- **display** — Reset the badge background at a table cell edge ([`9cd5eca8`](https://github.com/xynogen/pix-mono/commit/9cd5eca8))

---

## 25 Nov 2026 · 08:59

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20261125-0859">release-20261125-0859</a></sub>

### Fixes

- **display** — Heavy rule under the table header ([`164e32b3`](https://github.com/xynogen/pix-mono/commit/164e32b3))

---

## 25 Nov 2026 · 02:41

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20261125-0241">release-20261125-0241</a></sub>

### Fixes

- **display** — Stop badge tint bleeding past the text ([`661af9e4`](https://github.com/xynogen/pix-mono/commit/661af9e4))
- **display** — Apply table changes on /reload ([`8dddf72a`](https://github.com/xynogen/pix-mono/commit/8dddf72a))
- **display** — Draw Markdown tables without a background ([`36b0adbc`](https://github.com/xynogen/pix-mono/commit/36b0adbc))

---

## 24 Nov 2026 · 21:33

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20261124-2133">release-20261124-2133</a></sub>

### Features

- **display** — Themed Markdown tables with alignment and stripes ([`e63e85a8`](https://github.com/xynogen/pix-mono/commit/e63e85a8))
- **display** — LaTeX and Mermaid images, unified ::card, drop ::chart ([`d150a0af`](https://github.com/xynogen/pix-mono/commit/d150a0af))
- **display** — Render display directives in assistant replies ([`81f14f33`](https://github.com/xynogen/pix-mono/commit/81f14f33))
- **pretty** — Re-export image and capability helpers from tui ([`06f4f65d`](https://github.com/xynogen/pix-mono/commit/06f4f65d))
- **runtime** — Add npm-prefix for on-demand package installs ([`826417a5`](https://github.com/xynogen/pix-mono/commit/826417a5))

### Fixes

- **9router** — Treat gpt-6 models as image-capable in the vision fallback ([`c7bf90ff`](https://github.com/xynogen/pix-mono/commit/c7bf90ff))
- **core** — Pin dependency ranges to the versions bumped in bfc96218 ([`9d039616`](https://github.com/xynogen/pix-mono/commit/9d039616))
- **display** — Accept Windows paths in ::image ([`2b6b1f37`](https://github.com/xynogen/pix-mono/commit/2b6b1f37))
- **find** — Match the SDK glob semantics on the FFF path ([`8386c92c`](https://github.com/xynogen/pix-mono/commit/8386c92c))
- **runtime** — Keep /pix open across a package panel's steps ([`31858610`](https://github.com/xynogen/pix-mono/commit/31858610))
- Support pi 1.6.0 readonly render output ([`5fc6cc7e`](https://github.com/xynogen/pix-mono/commit/5fc6cc7e))

---

## 19 Nov 2026 · 15:33

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20261119-1533">release-20261119-1533</a></sub>

### Features

- **prompts** — Unify approval labels as aligned "Allow — <verb> <object>" / "Deny — ..." ([`5e4f6e0f`](https://github.com/xynogen/pix-mono/commit/5e4f6e0f))
- **skills** — Add swamp workflow skill ([`06a76e59`](https://github.com/xynogen/pix-mono/commit/06a76e59))
- **sudo,pix-ssh** — Add nuclear-only "Allow root for this session" ([`510ec554`](https://github.com/xynogen/pix-mono/commit/510ec554))

### Fixes

- **aria2** — Name downloads from the requested URL, not the redirect hash ([`9a843426`](https://github.com/xynogen/pix-mono/commit/9a843426))
- **proc,pix-aria2** — Issue handles through uniqueLfid ([`eaaa8a5d`](https://github.com/xynogen/pix-mono/commit/eaaa8a5d))
- **runtime** — Share unattended state across per-extension event wrappers ([`6e5dc619`](https://github.com/xynogen/pix-mono/commit/6e5dc619))

---

## 16 Nov 2026 · 13:50

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20261116-1350">release-20261116-1350</a></sub>

### Fixes

- **diagnostics** — Confirm clean rechecks when typescript-language-server stays silent ([`dd0b3f6e`](https://github.com/xynogen/pix-mono/commit/dd0b3f6e))
- **nudge** — Steer the model to search deferred tools by task before bash ([`7e1ef76b`](https://github.com/xynogen/pix-mono/commit/7e1ef76b))
- **prompts** — Require evidence for assumptions and broker secrets by reference ([`3ad0e70b`](https://github.com/xynogen/pix-mono/commit/3ad0e70b))
- List only top-level folders in home or filesystem root ([`fbb8e41f`](https://github.com/xynogen/pix-mono/commit/fbb8e41f))

---

## 13 Nov 2026 · 23:43

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20261113-2343">release-20261113-2343</a></sub>

### Fixes

- Stop tool results repeating the call row title ([`5e985143`](https://github.com/xynogen/pix-mono/commit/5e985143))

---

## 13 Nov 2026 · 10:47

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20261113-1047">release-20261113-1047</a></sub>

### Breaking changes

- Merge tool groups into action tools and ship per-package usage skills ([`16c84572`](https://github.com/xynogen/pix-mono/commit/16c84572))
  <br>tool names change. - pix-web: `fetch`, `search` -> `web` (actions fetch, search) - pix-astgrep: `ast_outline`, `ast_read_symbol`, `ast_read_enclosing`, `ast_search`, `ast_replace`, `symbol_search` -> `ast` (actions outline, symbol, enclosing, search, replace, symbols) - pix-diagnostics: `lsp_diagnostics`, `lsp_navigation`, `lsp_diagnostic_mark` -> `lsp` (actions diagnostics, navigate, mark); the mark action's own `action` field is now `op`

### Features

- **ask** — Reject single-select options that bundle subsets ([`f5adbf7f`](https://github.com/xynogen/pix-mono/commit/f5adbf7f))
- **graph** — Add analyze action for hotspots, hidden coupling and untested files ([`3ba451f5`](https://github.com/xynogen/pix-mono/commit/3ba451f5))
- **runtime** — Own project .pi layout; python_run installs packages into .pi/pix-python/venv ([`ca3171c7`](https://github.com/xynogen/pix-mono/commit/ca3171c7))
- **runtime,pretty,data** — Add host/tui/ai and fs/crypto/net facades with import lint ([`e19f122b`](https://github.com/xynogen/pix-mono/commit/e19f122b))
- **skills** — Ship a usage skill for every tool package ([`661dae27`](https://github.com/xynogen/pix-mono/commit/661dae27))
- **subagent** — Add /agent command with display-only result card ([`b52383cd`](https://github.com/xynogen/pix-mono/commit/b52383cd))

### Fixes

- **diagnostics** — Keep output when one line exceeds the byte cap ([`9f2c5d14`](https://github.com/xynogen/pix-mono/commit/9f2c5d14))
- **mcp** — Use recheck's pure-JS backend on Windows ([`fddeef41`](https://github.com/xynogen/pix-mono/commit/fddeef41))
- **sudo** — Pass the validated password to the command run ([`fbdff6d7`](https://github.com/xynogen/pix-mono/commit/fbdff6d7))
- Guard every feature extension entry with once() ([`a84b21de`](https://github.com/xynogen/pix-mono/commit/a84b21de))
- Route platform checks and data-loss writes through runtime ([`de2ac90a`](https://github.com/xynogen/pix-mono/commit/de2ac90a))

---

## 11 Nov 2026 · 09:32

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20261111-0932">release-20261111-0932</a></sub>

### Fixes

- **gate** — Redirect .env access to read_env when installed ([`eae7ebb2`](https://github.com/xynogen/pix-mono/commit/eae7ebb2))
- **pretty** — Limit history chips to user Markdown ([`edc36e51`](https://github.com/xynogen/pix-mono/commit/edc36e51))

---

## 10 Nov 2026 · 11:35

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20261110-1135">release-20261110-1135</a></sub>

### Fixes

- **mcp** — Check indexed access in source and tests ([`aec3ca7e`](https://github.com/xynogen/pix-mono/commit/aec3ca7e))
- **models** — Reload the picker from a live router refresh ([`38030be8`](https://github.com/xynogen/pix-mono/commit/38030be8))

---

## 10 Nov 2026 · 15:24

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20261110-1524">release-20261110-1524</a></sub>

### Fixes

- **ui** — Structure tool results and separate sub-action titles ([`662121b6`](https://github.com/xynogen/pix-mono/commit/662121b6))

---

## 10 Nov 2026 · 10:53

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20261110-1053">release-20261110-1053</a></sub>

### Features

- **ssh** — Share file operations with local tools through SFTP ([`2488ca60`](https://github.com/xynogen/pix-mono/commit/2488ca60))

### Fixes

- **pretty** — Hide transcript images while overlays are visible ([`dfd7d499`](https://github.com/xynogen/pix-mono/commit/dfd7d499))
- **prompts** — Favor context and judgment over rigid task rules ([`eb12328f`](https://github.com/xynogen/pix-mono/commit/eb12328f))

---

## 10 Nov 2026 · 01:46

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20261110-0146">release-20261110-0146</a></sub>

### Features

- **pix** — Add session-scoped nuclear approval mode ([`342333fb`](https://github.com/xynogen/pix-mono/commit/342333fb))

### Fixes

- **ask** — Clean up TUI and RPC cancellation lifecycles ([`5d73f0d6`](https://github.com/xynogen/pix-mono/commit/5d73f0d6))
- **footer** — Show approval mode before service statuses ([`dbb96e94`](https://github.com/xynogen/pix-mono/commit/dbb96e94))
- **runtime** — Enforce UTF-8 byte limits across tools ([`b7f8871b`](https://github.com/xynogen/pix-mono/commit/b7f8871b))
- **runtime** — Centralize cancellation and harden tool abort handling ([`9e45bb92`](https://github.com/xynogen/pix-mono/commit/9e45bb92))
- **ssh** — Prompt safely for changed host keys ([`992cba44`](https://github.com/xynogen/pix-mono/commit/992cba44))
- **voice** — Respect cancellation before writes and playback ([`4ff7657a`](https://github.com/xynogen/pix-mono/commit/4ff7657a))

---

## 9 Nov 2026 · 12:14

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20261109-1214">release-20261109-1214</a></sub>

### Fixes

- **pix** — Notify only when SSH and sudo need input ([`ad5cb2b6`](https://github.com/xynogen/pix-mono/commit/ad5cb2b6))

---

## 8 Nov 2026 · 15:38

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20261108-1538">release-20261108-1538</a></sub>

### Fixes

- **pix** — Preserve user control in optimizer and SOP ([`5cb273c9`](https://github.com/xynogen/pix-mono/commit/5cb273c9))

---

## 8 Nov 2026 · 03:03

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20261108-0303">release-20261108-0303</a></sub>

### Fixes

- **mcp** — Unify MCP tool labels and error status ([`434b307c`](https://github.com/xynogen/pix-mono/commit/434b307c))

---

## 6 Nov 2026 · 19:33

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20261106-1933">release-20261106-1933</a></sub>

### Fixes

- **runtime** — Preserve zero NVIDIA GPU usage ([`d15cc4cd`](https://github.com/xynogen/pix-mono/commit/d15cc4cd))

---

## 6 Nov 2026 · 17:52

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20261106-1752">release-20261106-1752</a></sub>

### Fixes

- **mcp** — Route SDK diagnostics through runtime UI ([`3dedc0f6`](https://github.com/xynogen/pix-mono/commit/3dedc0f6))
- **pix** — Use welcome overlay and preserve OAuth issuer stamps ([`cc6d3fa4`](https://github.com/xynogen/pix-mono/commit/cc6d3fa4))

---

## 6 Nov 2026 · 16:39

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20261106-1639">release-20261106-1639</a></sub>

### Fixes

- **runtime** — Align settings UI and keep active tabs visible ([`b7970d1e`](https://github.com/xynogen/pix-mono/commit/b7970d1e))

---

## 6 Nov 2026 · 09:58

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20261106-0958">release-20261106-0958</a></sub>

### Fixes

- **core** — Correct render caches and session cost tracking ([`b544a8b8`](https://github.com/xynogen/pix-mono/commit/b544a8b8))
- **footer** — Group model context and cross-platform hardware stats ([`e024d8d8`](https://github.com/xynogen/pix-mono/commit/e024d8d8))
- **pix** — Contain MCP logs and improve runtime reliability ([`6c1cab7e`](https://github.com/xynogen/pix-mono/commit/6c1cab7e))
- **welcome** — Read bundle version through host events ([`32b193c1`](https://github.com/xynogen/pix-mono/commit/32b193c1))
- **welcome** — Refine banner text colors and show bundle version ([`0951db83`](https://github.com/xynogen/pix-mono/commit/0951db83))

---

## 5 Nov 2026 · 09:35

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20261105-0935">release-20261105-0935</a></sub>

### Fixes

- **core** — Skip a missing or broken member instead of failing Pi startup ([`aad72d5b`](https://github.com/xynogen/pix-mono/commit/aad72d5b))
- **footer** — Pad footer one column from each edge ([`aede07bc`](https://github.com/xynogen/pix-mono/commit/aede07bc))
- **pretty** — Defer command highlighting until execution starts ([`259cd3b5`](https://github.com/xynogen/pix-mono/commit/259cd3b5))
- **proc** — Align widget timer flush right, show processes from other agents ([`e3566a84`](https://github.com/xynogen/pix-mono/commit/e3566a84))
- **scripts** — Sort packages in dev-link so settings order matches on every OS ([`bb9691e2`](https://github.com/xynogen/pix-mono/commit/bb9691e2))

---

## 4 Nov 2026 · 15:32

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20261104-1532">release-20261104-1532</a></sub>

### Features

- **codemode** — Fill child-call rows to the width and fade the args ([`fcdf51a5`](https://github.com/xynogen/pix-mono/commit/fcdf51a5))
- **core** — Weight native tools inside tool_search ranking ([`9d2c6655`](https://github.com/xynogen/pix-mono/commit/9d2c6655))
- **core** — Rank native tools above MCP in tool_search results ([`a493cced`](https://github.com/xynogen/pix-mono/commit/a493cced))
- **diagnostics** — Show last-check age at the right of the LSP widget ([`86ad57d5`](https://github.com/xynogen/pix-mono/commit/86ad57d5))
- **footer** — Show CPU/GPU/RAM/temp and a clock on the right ([`7766ee4a`](https://github.com/xynogen/pix-mono/commit/7766ee4a))
- **footer** — Group the model block with live data flush right ([`7f947ae1`](https://github.com/xynogen/pix-mono/commit/7f947ae1))
- **graph** — Resolve tsconfig path aliases and mock specifiers ([`2df8a3a1`](https://github.com/xynogen/pix-mono/commit/2df8a3a1))
- **graph** — Fold impact per package when direct dependents overflow ([`2cc00430`](https://github.com/xynogen/pix-mono/commit/2cc00430))
- **graph** — Class member nodes and PageRank seed tie-break ([`bbcdf290`](https://github.com/xynogen/pix-mono/commit/bbcdf290))
- **graph** — Rebuild a stale graph before query/impact, fold large impact ([`9c85245f`](https://github.com/xynogen/pix-mono/commit/9c85245f))
- **graph** — Link same-file uses of top-level declarations ([`f111cbd3`](https://github.com/xynogen/pix-mono/commit/f111cbd3))
- **graph** — Add references edges and stale-graph note ([`362159b6`](https://github.com/xynogen/pix-mono/commit/362159b6))
- **graph** — Add impact action for reverse dependencies ([`101fe878`](https://github.com/xynogen/pix-mono/commit/101fe878))
- **notify** — Sound/popup when the agent waits on you ([`85b7a502`](https://github.com/xynogen/pix-mono/commit/85b7a502))
- **nudge** — Point a grep for one identifier at graph impact ([`3b463621`](https://github.com/xynogen/pix-mono/commit/3b463621))
- **nudge** — Repeat a nudge every 5th shell use of its category ([`e28efb65`](https://github.com/xynogen/pix-mono/commit/e28efb65))
- **nudge** — Point whole reads of large source files at ast_outline ([`91267617`](https://github.com/xynogen/pix-mono/commit/91267617))
- **nudge** — Name deferred tools and load nudge targets ([`79419ce4`](https://github.com/xynogen/pix-mono/commit/79419ce4))
- **pretty** — Solid status rule that fades in and out at both ends ([`802fb54f`](https://github.com/xynogen/pix-mono/commit/802fb54f))
- **skills** — Add agents skill ([`ec2cc323`](https://github.com/xynogen/pix-mono/commit/ec2cc323))
- Fade every cut tool preview and show the expand key in its footer ([`e7f0b771`](https://github.com/xynogen/pix-mono/commit/e7f0b771))

### Fixes

- **core** — Keep reads above the first edited line unmasked ([`4673fb28`](https://github.com/xynogen/pix-mono/commit/4673fb28))
- **core** — Keep tool output under 2,000 chars unmasked ([`04d04bf9`](https://github.com/xynogen/pix-mono/commit/04d04bf9))
- **diagnostics** — Name references and callers in lsp_navigation description ([`70b99615`](https://github.com/xynogen/pix-mono/commit/70b99615))
- **notify** — List only notification sounds and shorten the herdr note ([`7c67a9f1`](https://github.com/xynogen/pix-mono/commit/7c67a9f1))
- **proc** — Confirm orphan cleanup in the shared overlay, Keep first ([`5f315a23`](https://github.com/xynogen/pix-mono/commit/5f315a23))
- **runtime** — Adopt reloaded section schemas into the surviving runtime ([`790913bd`](https://github.com/xynogen/pix-mono/commit/790913bd))
- **runtime** — Keep TUI prototype methods in the /pix settings panel ([`fba656db`](https://github.com/xynogen/pix-mono/commit/fba656db))
- **write** — Keep the create preview while a new chunk highlights ([`73391738`](https://github.com/xynogen/pix-mono/commit/73391738))
- Make tool descriptions findable by tool_search ([`8cf6a13c`](https://github.com/xynogen/pix-mono/commit/8cf6a13c))

---

## 3 Nov 2026 · 14:31

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20261103-1431">release-20261103-1431</a></sub>

### Features

- **footer** — Mark estimated session cost with ~$ ([`4b1e1438`](https://github.com/xynogen/pix-mono/commit/4b1e1438))
- **models** — Make /model open the pix picker ([`c5e9f056`](https://github.com/xynogen/pix-mono/commit/c5e9f056))
- **nudge** — Steer bash toward powershell on Windows ([`9d59aebd`](https://github.com/xynogen/pix-mono/commit/9d59aebd))
- **pretty** — Fade truncated previews instead of a hard cut ([`0b809d84`](https://github.com/xynogen/pix-mono/commit/0b809d84))
- **runtime** — Open a /pix tab directly with /pix <tab> ([`91909b3b`](https://github.com/xynogen/pix-mono/commit/91909b3b))
- **runtime** — Cycle the Pi theme from /pix settings ([`1bb89d11`](https://github.com/xynogen/pix-mono/commit/1bb89d11))
- **skills** — Fade long skill results and truncated picker rows ([`3fe8cc33`](https://github.com/xynogen/pix-mono/commit/3fe8cc33))
- **skills** — Add report skill ([`ba3a188e`](https://github.com/xynogen/pix-mono/commit/ba3a188e))
- **ssh** — Fade the last preview rows of collapsed output ([`4b941815`](https://github.com/xynogen/pix-mono/commit/4b941815))
- **sudo** — Fade the last preview rows of collapsed output ([`6afe3b05`](https://github.com/xynogen/pix-mono/commit/6afe3b05))
- **themes** — Add 8 dark themes ([`5d27751b`](https://github.com/xynogen/pix-mono/commit/5d27751b))
- **voice** — Fade the last preview rows of collapsed output ([`53d1c674`](https://github.com/xynogen/pix-mono/commit/53d1c674))
- **web** — Fade the fetch/search preview instead of a hard cut ([`953d5d3c`](https://github.com/xynogen/pix-mono/commit/953d5d3c))
- **write** — Fade the last rows of the collapsed content preview ([`e1b6bf3a`](https://github.com/xynogen/pix-mono/commit/e1b6bf3a))

### Fixes

- **ask** — Short, fixable argument errors ([`dd69892a`](https://github.com/xynogen/pix-mono/commit/dd69892a))
- **edit** — Short, fixable argument errors ([`d642292b`](https://github.com/xynogen/pix-mono/commit/d642292b))
- **mcp** — Use the host keyHint for the expand hint ([`4553dc9e`](https://github.com/xynogen/pix-mono/commit/4553dc9e))
- **mcp** — Refuse non-web OAuth authorization URLs ([`ba4dfaca`](https://github.com/xynogen/pix-mono/commit/ba4dfaca))
- **models** — Register only /model ([`71b97b1c`](https://github.com/xynogen/pix-mono/commit/71b97b1c))
- **pretty** — Fade overflowing widget rows instead of an ellipsis ([`15073c81`](https://github.com/xynogen/pix-mono/commit/15073c81))
- **prompts** — Keep English technical terms untranslated ([`41c9b502`](https://github.com/xynogen/pix-mono/commit/41c9b502))
- **runtime** — Stop a child whose output passes maxBuffer ([`73cc950a`](https://github.com/xynogen/pix-mono/commit/73cc950a))
- **runtime** — Start Windows helpers from / under WSL ([`85e2d903`](https://github.com/xynogen/pix-mono/commit/85e2d903))
- **skills** — Keep English technical terms in report skill ([`9fae297b`](https://github.com/xynogen/pix-mono/commit/9fae297b))
- **toolbox** — List always-on, then direct, then deferred tools ([`e21e96d5`](https://github.com/xynogen/pix-mono/commit/e21e96d5))
- **update** — Warn when packages stay old on stale npm metadata ([`7f999732`](https://github.com/xynogen/pix-mono/commit/7f999732))

---

## 1 Nov 2026 · 20:52

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20261101-2052">release-20261101-2052</a></sub>

### Features

- **pretty** — Add composable text fade for activity widgets ([`87fd1239`](https://github.com/xynogen/pix-mono/commit/87fd1239))
- **runtime** — Embed web, optimizer, tools, and MCP settings in /pix ([`f96d19c3`](https://github.com/xynogen/pix-mono/commit/f96d19c3))
- **runtime** — Integrate standalone package settings into pix ([`63389fcf`](https://github.com/xynogen/pix-mono/commit/63389fcf))
- **todo** — Add compact live progress widget ([`b33f6b96`](https://github.com/xynogen/pix-mono/commit/b33f6b96))

### Fixes

- **core** — Unify activity widgets and refresh branding ([`2ef0ab0c`](https://github.com/xynogen/pix-mono/commit/2ef0ab0c))
- **runtime** — Order /pix tabs by how often they change ([`406b962a`](https://github.com/xynogen/pix-mono/commit/406b962a))

---

## 31 Oct 2026 · 15:18

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20261031-1518">release-20261031-1518</a></sub>

### Fixes

- **core** — Enable PowerShell on Windows and prepare patch release ([`f4646e1f`](https://github.com/xynogen/pix-mono/commit/f4646e1f))

---

## 30 Oct 2026 · 11:43

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20261030-1143">release-20261030-1143</a></sub>

### Fixes

- **mcp** — Adjust logger handler lifecycle ([`d69707f5`](https://github.com/xynogen/pix-mono/commit/d69707f5))
- **nudge** — Separate MCP and native deferred counts ([`aa00f6ea`](https://github.com/xynogen/pix-mono/commit/aa00f6ea))
- **ui** — Clarify tool counts and align web result previews ([`c423e164`](https://github.com/xynogen/pix-mono/commit/c423e164))
- **welcome** — Add top margin to startup banner ([`4fb56193`](https://github.com/xynogen/pix-mono/commit/4fb56193))
- **welcome** — Render startup banner above notifications ([`aad1cabf`](https://github.com/xynogen/pix-mono/commit/aad1cabf))

---

## 29 Oct 2026 · 16:31

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20261029-1631">release-20261029-1631</a></sub>

### Fixes

- **pretty** — Keep widget order stable ([`90049771`](https://github.com/xynogen/pix-mono/commit/90049771))

---

## 29 Oct 2026 · 12:31

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20261029-1231">release-20261029-1231</a></sub>

### Features

- **core** — Add working timer and opt-in continuation reminders ([`a9992e46`](https://github.com/xynogen/pix-mono/commit/a9992e46))

### Fixes

- **9router** — Merge router reasoning capability fix (#24) ([`0db75d0b`](https://github.com/xynogen/pix-mono/commit/0db75d0b))
- **9router** — Read reasoning from router capabilities first ([`1b862b60`](https://github.com/xynogen/pix-mono/commit/1b862b60))
- **models** — Fill missing thinking level maps at runtime ([`5d3d9c1e`](https://github.com/xynogen/pix-mono/commit/5d3d9c1e))
- **voice** — Keep Cartesia default model name generic ([`a97d7a6b`](https://github.com/xynogen/pix-mono/commit/a97d7a6b))
- **voice** — Merge Cartesia model migration (#22) ([`a85f0c49`](https://github.com/xynogen/pix-mono/commit/a85f0c49))
- **voice** — Refresh speech models and provider request formats ([`4bc0eacd`](https://github.com/xynogen/pix-mono/commit/4bc0eacd))
- Move Cartesia text-to-speech to sonic-3.6 before October 20 ([`1146bba7`](https://github.com/xynogen/pix-mono/commit/1146bba7))

---

## 29 Oct 2026 · 09:52

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20261029-0952">release-20261029-0952</a></sub>

### Fixes

- **gate** — Keep commands in tool cards and simplify approval prompts ([`f07f04c1`](https://github.com/xynogen/pix-mono/commit/f07f04c1))

---

## 28 Oct 2026 · 16:25

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20261028-1625">release-20261028-1625</a></sub>

### Fixes

- **9router** — No placeholder base URL; stay unconfigured until NINEROUTER_URL is set ([`bfbdb5ad`](https://github.com/xynogen/pix-mono/commit/bfbdb5ad))
- **aria2** — Kill the daemon when RPC never comes up; respawn after a crash ([`c21b8f92`](https://github.com/xynogen/pix-mono/commit/c21b8f92))
- **ask** — Headless cancel keeps partial answers; dedupe multi-select numbers ([`dcfc5c2a`](https://github.com/xynogen/pix-mono/commit/dcfc5c2a))
- **astgrep** — Real line diff in previews, single-pass rewrite, atomic writes ([`c3eaaf8c`](https://github.com/xynogen/pix-mono/commit/c3eaaf8c))
- **commands** — /btw publishes once, prunes finished jobs, disposes a session whose setup failed ([`194a10ec`](https://github.com/xynogen/pix-mono/commit/194a10ec))
- **data** — A cache in an old shape refetches instead of throwing; atomic cache writes ([`8a1cd57f`](https://github.com/xynogen/pix-mono/commit/8a1cd57f))
- **diagnostics** — Restart crashed LSP servers, deadline initialize and requests, honor abort ([`b9e0d539`](https://github.com/xynogen/pix-mono/commit/b9e0d539))
- **gate** — Strip g/y flags from user rules so matching stays stateless ([`85e2fe36`](https://github.com/xynogen/pix-mono/commit/85e2fe36))
- **graph** — Parse CLI flags with util.parseArgs; create .pi/graph before writing legacy HTML ([`c4f2763a`](https://github.com/xynogen/pix-mono/commit/c4f2763a))
- **grep** — FFF searches case-sensitively like ripgrep; ignoreCase uses the SDK path ([`f80efea5`](https://github.com/xynogen/pix-mono/commit/f80efea5))
- **mcp** — Atomic OAuth token writes; callback server answers 400 to a malformed Host ([`a6a5b01f`](https://github.com/xynogen/pix-mono/commit/a6a5b01f))
- **models** — Esc closes the picker even while models reload ([`c4475de1`](https://github.com/xynogen/pix-mono/commit/c4475de1))
- **nudge** — Terser capability reminder naming only registered tools; clearer loop and bash nudge text ([`9a6263ac`](https://github.com/xynogen/pix-mono/commit/9a6263ac))
- **optimizer** — Report a failed toggle save instead of an unhandled rejection ([`6b97306f`](https://github.com/xynogen/pix-mono/commit/6b97306f))
- **proc** — Handle spawn errors, never signal pgid <= 1, report log write failures ([`af805b93`](https://github.com/xynogen/pix-mono/commit/af805b93))
- **search** — Repaint the @ picker when the async file list arrives ([`ab0bff77`](https://github.com/xynogen/pix-mono/commit/ab0bff77))
- **skills** — Stream remote files with a running byte cap ([`13c37057`](https://github.com/xynogen/pix-mono/commit/13c37057))
- **ssh** — Reject hosts and users that ssh would parse as options ([`d51d979f`](https://github.com/xynogen/pix-mono/commit/d51d979f))
- **subagent** — Resume waits for the previous run, owns its abort controller, keeps stopped ([`a262325a`](https://github.com/xynogen/pix-mono/commit/a262325a))
- **sudo** — Do not register sudo_run on Windows ([`5db9cfdb`](https://github.com/xynogen/pix-mono/commit/5db9cfdb))
- **update** — A timed-out or killed update no longer reports success ([`e7d4eaa2`](https://github.com/xynogen/pix-mono/commit/e7d4eaa2))
- **voice** — A failed dictation start no longer arms hold-to-talk ([`4348ee49`](https://github.com/xynogen/pix-mono/commit/4348ee49))
- **voice** — No placeholder 9Router URL; provider needs URL and key ([`1566e900`](https://github.com/xynogen/pix-mono/commit/1566e900))
- **web** — Fail closed on DNS errors, block reserved ranges; no default 9Router URL ([`8afcf25f`](https://github.com/xynogen/pix-mono/commit/8afcf25f))
- **welcome** — Append missing .gitignore rules instead of rewriting; ask once per repo ([`dfea17f4`](https://github.com/xynogen/pix-mono/commit/dfea17f4))

---

## 28 Oct 2026 · 11:06

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20261028-1106">release-20261028-1106</a></sub>

### Fixes

- **prompts** — SOP forbids handing users commands the agent can run ([`4f87c37c`](https://github.com/xynogen/pix-mono/commit/4f87c37c))

---

## 28 Oct 2026 · 10:35

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20261028-1035">release-20261028-1035</a></sub>

### Features

- **nudge** — Click a nudge card to expand/collapse it, like tool results ([`718bfae2`](https://github.com/xynogen/pix-mono/commit/718bfae2))
- **pretty** — clickToggle helper; nudge, subagent and btw cards expand on click ([`4899473e`](https://github.com/xynogen/pix-mono/commit/4899473e))

### Fixes

- **nudge** — Orientation row reads '<n> tools · <n> deferred · <n> capabilities' ([`4f6e8bfe`](https://github.com/xynogen/pix-mono/commit/4f6e8bfe))
- **nudge** — Expanded nudge card shows the exact text sent to the model ([`42eeb072`](https://github.com/xynogen/pix-mono/commit/42eeb072))
- **runtime** — Validate gate.autoApprove regex, drop invalid patterns with a diagnostic ([`5313db03`](https://github.com/xynogen/pix-mono/commit/5313db03))
- **ssh,pix-sudo,pix-pretty** — One-time Allow is not remembered, exhausted password never runs ([`d55f9f46`](https://github.com/xynogen/pix-mono/commit/d55f9f46))

---

## 27 Oct 2026 · 18:18

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20261027-1818">release-20261027-1818</a></sub>

### Fixes

- **ssh** — Re-check key auth when a password is cached, add fresh option, report auth method ([`3f391371`](https://github.com/xynogen/pix-mono/commit/3f391371))

---

## 27 Oct 2026 · 12:05

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20261027-1205">release-20261027-1205</a></sub>

### Features

- **core,pix-toolbox** — Unify always-on tools (read, bash, edit, write, tool_search, codemode) ([`dd227e96`](https://github.com/xynogen/pix-mono/commit/dd227e96))
- **python,pix-sudo,pix-ssh,pix-env** — Intent heads the approval modal ([`b4df54e0`](https://github.com/xynogen/pix-mono/commit/b4df54e0))
- **ssh** — Add "Allow for this session" approval choice ([`cc643e81`](https://github.com/xynogen/pix-mono/commit/cc643e81))

### Fixes

- **pretty** — Align command preview body under the tool name ([`273ade1b`](https://github.com/xynogen/pix-mono/commit/273ade1b))

---

## 26 Oct 2026 · 11:56

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20261026-1156">release-20261026-1156</a></sub>

### Features

- **nudge** — Only name tools the session has; nudge inline python to python_run ([`2cdb578f`](https://github.com/xynogen/pix-mono/commit/2cdb578f))
- **nudge** — Unified collapsed nudge card; nudge backgrounding and heredoc file writes ([`b9ee2a9d`](https://github.com/xynogen/pix-mono/commit/b9ee2a9d))
- **nudge** — Steer by measured session misses ([`5e7df85c`](https://github.com/xynogen/pix-mono/commit/5e7df85c))
- **pretty** — Add nudge icon key (hint, not warning); bump 1.33.0 ([`a336fb75`](https://github.com/xynogen/pix-mono/commit/a336fb75))
- **pretty,pix-runtime** — Multi-value overlay approval; python3 in binary catalog ([`ecebdfa2`](https://github.com/xynogen/pix-mono/commit/ecebdfa2))
- **python** — python_run tool for local Python snippets ([`b4e7ab77`](https://github.com/xynogen/pix-mono/commit/b4e7ab77))

### Fixes

- **python** — Render the code viewer once args are complete ([`a3e46e7c`](https://github.com/xynogen/pix-mono/commit/a3e46e7c))

---

## 23 Oct 2026 · 17:41

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20261023-1741">release-20261023-1741</a></sub>

### Features

- **core** — Mask older tool output over the compaction threshold ([`4d3e67b2`](https://github.com/xynogen/pix-mono/commit/4d3e67b2))
- **diagnostics** — Opt-in syntax guard for edits ([`433874cf`](https://github.com/xynogen/pix-mono/commit/433874cf))
- **edit** — Return fresh anchors after a successful edit ([`242a2ae1`](https://github.com/xynogen/pix-mono/commit/242a2ae1))
- **grep** — Add LINE#HASH edit anchors to match rows ([`86eddf3c`](https://github.com/xynogen/pix-mono/commit/86eddf3c))
- **runtime** — Add edit section and compaction mask knobs ([`3f983727`](https://github.com/xynogen/pix-mono/commit/3f983727))
- **skills** — Add long-task skill ([`575ff4c7`](https://github.com/xynogen/pix-mono/commit/575ff4c7))

### Fixes

- **core** — Mask stale reads, load grep/find as core tools, bump pins ([`3917df3f`](https://github.com/xynogen/pix-mono/commit/3917df3f))
- **diagnostics** — Report only errors after edit/write ([`311f2047`](https://github.com/xynogen/pix-mono/commit/311f2047))
- **edit** — Show current anchors on stale or out-of-bounds anchor ([`f1f04f39`](https://github.com/xynogen/pix-mono/commit/f1f04f39))
- **grep** — Steer to a narrower query before cursor paging ([`88f9c79f`](https://github.com/xynogen/pix-mono/commit/88f9c79f))
- **mcp** — Register direct tools in a stable order ([`b6a24256`](https://github.com/xynogen/pix-mono/commit/b6a24256))
- **nudge** — Deliver nudges in tool results and add doom-loop detection ([`b6023433`](https://github.com/xynogen/pix-mono/commit/b6023433))
- **proc** — Show one line per command in widget and modal ([`4d35926e`](https://github.com/xynogen/pix-mono/commit/4d35926e))
- **read** — Suggest similar file names on ENOENT ([`08d5a2fe`](https://github.com/xynogen/pix-mono/commit/08d5a2fe))
- **subagent** — Ask for a structured brief in the prompt field ([`fa297ba2`](https://github.com/xynogen/pix-mono/commit/fa297ba2))
- **todo** — Send reminder as visible message, not system-prompt rewrite ([`f649b2a5`](https://github.com/xynogen/pix-mono/commit/f649b2a5))

---

## 22 Oct 2026 · 18:01

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20261022-1801">release-20261022-1801</a></sub>

### Features

- **graph** — Parse non-TS languages via shared ast-grep engine in pix-runtime ([`294686a8`](https://github.com/xynogen/pix-mono/commit/294686a8))
- **graph** — Resolved imports, module boundaries, agent-written summaries ([`06996bf7`](https://github.com/xynogen/pix-mono/commit/06996bf7))

### Fixes

- **graph** — Stem match needs the shared prefix to cover the shorter word ([`0f88b810`](https://github.com/xynogen/pix-mono/commit/0f88b810))

---

## 22 Oct 2026 · 11:07

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20261022-1107">release-20261022-1107</a></sub>

### Features

- **pretty** — Clickable OSC 8 paths in tool headers ([`3b485b52`](https://github.com/xynogen/pix-mono/commit/3b485b52))

### Fixes

- **codemode** — Align tool_search rows with the heading ([`b582e0bb`](https://github.com/xynogen/pix-mono/commit/b582e0bb))
- **core** — Adopt pi 1.4.0 summary strategy in compaction ([`eea7d328`](https://github.com/xynogen/pix-mono/commit/eea7d328))
- **diagnostics** — Indent results under the tool name, color rows by priority ([`e21c6a3b`](https://github.com/xynogen/pix-mono/commit/e21c6a3b))
- **diagnostics** — Never return the previous edit's diagnostics, sync edits incrementally ([`5134dac2`](https://github.com/xynogen/pix-mono/commit/5134dac2))
- **models** — Step thinking levels per model via pi-ai getSupportedThinkingLevels ([`94f1ca01`](https://github.com/xynogen/pix-mono/commit/94f1ca01))
- **runtime,pix-proc** — Split glued LFID words, keep proc names across sessions ([`34e9d1fb`](https://github.com/xynogen/pix-mono/commit/34e9d1fb))
- **search,pix-graph** — Run rg with --no-config ([`3d7f1227`](https://github.com/xynogen/pix-mono/commit/3d7f1227))
- **subagent** — Indent agent_control info under the tool name ([`94c828d0`](https://github.com/xynogen/pix-mono/commit/94c828d0))
- **todo** — Count only user prompts for the todo reminder ([`44221e0a`](https://github.com/xynogen/pix-mono/commit/44221e0a))
- **toolbox,pix-mcp** — Respect host tool restore and non-object MCP results ([`4c83e1a6`](https://github.com/xynogen/pix-mono/commit/4c83e1a6))
- Skip auto-compaction on aborted runs, prefer host tool durations ([`2e4f06fb`](https://github.com/xynogen/pix-mono/commit/2e4f06fb))

---

## 21 Oct 2026 · 16:44

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20261021-1644">release-20261021-1644</a></sub>

### Fixes

- **codemode** — Render tool_search as an indented, aligned tool list ([`f240434e`](https://github.com/xynogen/pix-mono/commit/f240434e))

---

## 21 Oct 2026 · 16:13

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20261021-1613">release-20261021-1613</a></sub>

### Fixes

- **mcp** — Stop stray action from shadowing proxy modes ([`ead6f43c`](https://github.com/xynogen/pix-mono/commit/ead6f43c))

---

## 21 Oct 2026 · 10:42

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20261021-1042">release-20261021-1042</a></sub>

### Fixes

- **bun.lock** — Restore @modelcontextprotocol/sdk 1.32.1 entry for frozen install on bun 1.3.13 ([`676b9cd1`](https://github.com/xynogen/pix-mono/commit/676b9cd1))
- **prompts,pix-optimizer** — tool_search-first SOP, narrower ponytail comment rule ([`66cfa44b`](https://github.com/xynogen/pix-mono/commit/66cfa44b))

---

## 16 Oct 2026 · 16:39

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20261016-1639">release-20261016-1639</a></sub>

### Fixes

- **skills** — Rewrite bundled skills for accuracy and token efficiency ([`31403455`](https://github.com/xynogen/pix-mono/commit/31403455))

---

## 16 Oct 2026 · 14:34

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20261016-1434">release-20261016-1434</a></sub>

### Fixes

- **proc** — Sync /proc modal with widget (hide removed/expired procs) ([`7b72dfe1`](https://github.com/xynogen/pix-mono/commit/7b72dfe1))

---

## 16 Oct 2026 · 13:11

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20261016-1311">release-20261016-1311</a></sub>

### Fixes

- **pretty** — Highlight common bash and PowerShell commands; fix(pix-codemode): show total time in call header; fix(pix-ssh): mark required params per action ([`eddc3164`](https://github.com/xynogen/pix-mono/commit/eddc3164))

---

## 16 Oct 2026 · 10:03

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20261016-1003">release-20261016-1003</a></sub>

### Fixes

- **footer** — Add optional width-aware wrapping ([`3b3146aa`](https://github.com/xynogen/pix-mono/commit/3b3146aa))

---

## 16 Oct 2026 · 09:19

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20261016-0919">release-20261016-0919</a></sub>

### Features

- **env** — Add gated env writes and validate explicit paths ([`d9970fb4`](https://github.com/xynogen/pix-mono/commit/d9970fb4))

### Fixes

- **edit** — Prefer hash anchors before exact-text fallback ([`7715772a`](https://github.com/xynogen/pix-mono/commit/7715772a))

---

## 15 Oct 2026 · 10:54

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20261015-1054">release-20261015-1054</a></sub>

### Fixes

- **core** — Repair multilingual AST and streamline LSP contracts ([`3281b67a`](https://github.com/xynogen/pix-mono/commit/3281b67a))

---

## 15 Oct 2026 · 09:29

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20261015-0929">release-20261015-0929</a></sub>

### Fixes

- **optimizer** — Preserve piped and redirected command output ([`597cc9ae`](https://github.com/xynogen/pix-mono/commit/597cc9ae))

---

## 14 Oct 2026 · 10:48

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20261014-1048">release-20261014-1048</a></sub>

### Features

- **models** — Split /models picker into Chat, Classifier and Image tabs ([`ee3c9d42`](https://github.com/xynogen/pix-mono/commit/ee3c9d42))

---

## 10 Oct 2026 · 19:14

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20261010-1914">release-20261010-1914</a></sub>

### Features

- **prompts** — Route user choices through ask_user in SOP ([`9af04df4`](https://github.com/xynogen/pix-mono/commit/9af04df4))

### Fixes

- **core** — Trim oversized messages so compaction can proceed ([`ed05e001`](https://github.com/xynogen/pix-mono/commit/ed05e001))
- **mcp** — Align tool spacing with self-rendered shells ([`a44a79e4`](https://github.com/xynogen/pix-mono/commit/a44a79e4))
- **mcp** — Share discovery and protect config writes ([`dccd65b1`](https://github.com/xynogen/pix-mono/commit/dccd65b1))
- **prompts** — Make bash last resort and move tool rules into tools ([`4aa52bd2`](https://github.com/xynogen/pix-mono/commit/4aa52bd2))
- **prompts** — Sync tool reuse assertion with SOP ([`4fb531dd`](https://github.com/xynogen/pix-mono/commit/4fb531dd))
- **prompts** — Keep compact multilingual style in SOP ([`09c2e9e7`](https://github.com/xynogen/pix-mono/commit/09c2e9e7))
- **prompts** — Use context-aware permissions and proportionate process ([`3bc58d64`](https://github.com/xynogen/pix-mono/commit/3bc58d64))
- **subagent** — Separate rendering and use structured agent rows ([`f2225cb1`](https://github.com/xynogen/pix-mono/commit/f2225cb1))
- **welcome** — Stop auto-ignoring .pi-lens ([`0a624d51`](https://github.com/xynogen/pix-mono/commit/0a624d51))

---

## 6 Oct 2026 · 16:44

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20261006-1644">release-20261006-1644</a></sub>

### Features

- **codemode** — Add Pix renderers and install integration ([`32cf5d99`](https://github.com/xynogen/pix-mono/commit/32cf5d99))
- **core** — Show plan modification age in modal ([`14488398`](https://github.com/xynogen/pix-mono/commit/14488398))
- **diagnostics** — Check LSP after edit and write ([`576bac41`](https://github.com/xynogen/pix-mono/commit/576bac41))
- **edit** — Support exact-text edits beside hash anchors ([`f39eb373`](https://github.com/xynogen/pix-mono/commit/f39eb373))
- **edit** — Use shared hashline anchors for read and edit ([`80872f24`](https://github.com/xynogen/pix-mono/commit/80872f24))
- **pretty** — Share highlighted parameter previews across tools ([`90686230`](https://github.com/xynogen/pix-mono/commit/90686230))
- **runtime** — Unify service settings and add footer controls ([`e9d7e2f2`](https://github.com/xynogen/pix-mono/commit/e9d7e2f2))

### Fixes

- **9router** — Detect cached GPT reasoning models ([`016ea9a4`](https://github.com/xynogen/pix-mono/commit/016ea9a4))
- **ci** — Make hyperlink rendering tests terminal-independent ([`9e4531b5`](https://github.com/xynogen/pix-mono/commit/9e4531b5))
- **ci** — Declare runtime dependency for test scripts ([`921191cc`](https://github.com/xynogen/pix-mono/commit/921191cc))
- **ci** — Resolve runtime icon catalog from local source ([`d29d4002`](https://github.com/xynogen/pix-mono/commit/d29d4002))
- **codemode** — Preserve direct tool renderers ([`e6b15ad8`](https://github.com/xynogen/pix-mono/commit/e6b15ad8))
- **codemode** — Hide script output in child result previews ([`8968ec83`](https://github.com/xynogen/pix-mono/commit/8968ec83))
- **codemode** — Share compact rows across tool call paths ([`8a5acdd7`](https://github.com/xynogen/pix-mono/commit/8a5acdd7))
- **codemode** — Render nested results beneath their tool calls ([`308d5c10`](https://github.com/xynogen/pix-mono/commit/308d5c10))
- **codemode** — Preserve native execution and wrap JSON output ([`816063f8`](https://github.com/xynogen/pix-mono/commit/816063f8))
- **codemode** — Wrap native tool after session start ([`26fa1c6f`](https://github.com/xynogen/pix-mono/commit/26fa1c6f))
- **commands** — Give /btw recent main-session context by default ([`20412298`](https://github.com/xynogen/pix-mono/commit/20412298))
- **core** — Guard plan edits without restricting other tools ([`8588f051`](https://github.com/xynogen/pix-mono/commit/8588f051))
- **core** — Sort saved plans by update time ([`44f64246`](https://github.com/xynogen/pix-mono/commit/44f64246))
- **deps** — Update proxy-addr to 2.0.8 ([`081bf3e6`](https://github.com/xynogen/pix-mono/commit/081bf3e6))
- **diagnostics** — Match file URIs and confirm empty diagnostics ([`22fd9db7`](https://github.com/xynogen/pix-mono/commit/22fd9db7))
- **edit** — Reject mixed edit formats in the tool schema ([`a00a8f2d`](https://github.com/xynogen/pix-mono/commit/a00a8f2d))
- **pretty** — Align tool lifecycle rendering and codemode calls ([`b01dc6aa`](https://github.com/xynogen/pix-mono/commit/b01dc6aa))
- **pretty** — Show final shell call status ([`528a59a9`](https://github.com/xynogen/pix-mono/commit/528a59a9))
- **pretty** — Use one tab for the shared body pad ([`ba368b0d`](https://github.com/xynogen/pix-mono/commit/ba368b0d))
- **pretty** — Align tool result bodies under the tool title ([`cb32691b`](https://github.com/xynogen/pix-mono/commit/cb32691b))
- **pretty** — Drop the 2-space indent from tool result bodies ([`e49f6449`](https://github.com/xynogen/pix-mono/commit/e49f6449))
- **pretty** — Align shell result body with the running title ([`cb29f0d5`](https://github.com/xynogen/pix-mono/commit/cb29f0d5))
- **pretty** — Align running titles and command previews ([`3383fd3e`](https://github.com/xynogen/pix-mono/commit/3383fd3e))
- **pretty** — Add missing widget separators ([`026b641f`](https://github.com/xynogen/pix-mono/commit/026b641f))
- **read** — Preserve anchored text for codemode callers ([`4e401ac9`](https://github.com/xynogen/pix-mono/commit/4e401ac9))
- **update** — Show the extension update command ([`63527157`](https://github.com/xynogen/pix-mono/commit/63527157))
- **welcome** — Set quietStartup so Pi's startup header stays hidden ([`887597f7`](https://github.com/xynogen/pix-mono/commit/887597f7))

---

## 2 Oct 2026 · 09:20

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20261002-0920">release-20261002-0920</a></sub>

### Fixes

- **skills** — Hide all bundled skills from the automatic prompt ([`6786a258`](https://github.com/xynogen/pix-mono/commit/6786a258))

---

## 1 Oct 2026 · 17:49

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20261001-1749">release-20261001-1749</a></sub>

### Features

- **9router** — Register System One classifier models ([`4c429ad3`](https://github.com/xynogen/pix-mono/commit/4c429ad3))
- **aria2** — Auto-install aria2c on Windows via binary catalog ([`43ec6bc9`](https://github.com/xynogen/pix-mono/commit/43ec6bc9))
- **ask** — Clipboard image via pix-runtime os layer (adds Windows) ([`005360f3`](https://github.com/xynogen/pix-mono/commit/005360f3))
- **astgrep,pix-env** — Register tools with deferred exposure so toolbox can defer them ([`9de422bb`](https://github.com/xynogen/pix-mono/commit/9de422bb))
- **core** — Shift+tab toggles plan mode, tab cycles thinking level on empty prompt ([`30c39ef6`](https://github.com/xynogen/pix-mono/commit/30c39ef6))
- **core** — Declare only core tools, defer the rest behind tool_search ([`f1db0d66`](https://github.com/xynogen/pix-mono/commit/f1db0d66))
- **core** — Tab in an empty prompt toggles plan mode, footer shows a mode icon ([`1ab5d11d`](https://github.com/xynogen/pix-mono/commit/1ab5d11d))
- **core** — Show plan edit as a prompt chip ([`04e41dd4`](https://github.com/xynogen/pix-mono/commit/04e41dd4))
- **core** — Model-driven plan edit, plan mode on new/edit, t and ctrl+alt+p toggle ([`2062106f`](https://github.com/xynogen/pix-mono/commit/2062106f))
- **core** — Add /plan mode with plan manager modal (CRUD) ([`cbac927c`](https://github.com/xynogen/pix-mono/commit/cbac927c))
- **display** — Render <prompt name> tags as prompt chips ([`f4e0790f`](https://github.com/xynogen/pix-mono/commit/f4e0790f))
- **gate** — Two-choice project trust prompt ([`fa6644bd`](https://github.com/xynogen/pix-mono/commit/fa6644bd))
- **gate** — Gate PowerShell and Windows commands, harden rules ([`99cd99ac`](https://github.com/xynogen/pix-mono/commit/99cd99ac))
- **graph** — Fade the hover focus and add a show-all-links toggle for large graphs ([`b9088737`](https://github.com/xynogen/pix-mono/commit/b9088737))
- **graph** — Replace the vis-network view with a d3-force canvas graph ([`f667580d`](https://github.com/xynogen/pix-mono/commit/f667580d))
- **graph** — Write an interactive graph.html view ([`a90c1af0`](https://github.com/xynogen/pix-mono/commit/a90c1af0))
- **hunk** — Auto-install hunk via binary catalog ([`2a772674`](https://github.com/xynogen/pix-mono/commit/2a772674))
- **mcp** — Support Pi mcp.json exposure, auth.provider, !command, instructions, panel fields ([`731542eb`](https://github.com/xynogen/pix-mono/commit/731542eb))
- **mcp** — Make resource tools opt-in and batch direct-tool skip warnings ([`8f4abd56`](https://github.com/xynogen/pix-mono/commit/8f4abd56))
- **models** — Show classifier models in their own picker section ([`af40820e`](https://github.com/xynogen/pix-mono/commit/af40820e))
- **models** — Save model and thinking prefs per project ([`1eea9cc7`](https://github.com/xynogen/pix-mono/commit/1eea9cc7))
- **optimizer** — Resolve and auto-install rtk via binary catalog ([`79d4cfc6`](https://github.com/xynogen/pix-mono/commit/79d4cfc6))
- **powershell** — Pretty-render Pi's powershell tool like bash ([`ca7aafa0`](https://github.com/xynogen/pix-mono/commit/ca7aafa0))
- **pretty** — Add model.classifier icon ([`051096e8`](https://github.com/xynogen/pix-mono/commit/051096e8))
- **pretty** — warnBinaryMissing — one warning per missing binary per session ([`c118a21e`](https://github.com/xynogen/pix-mono/commit/c118a21e))
- **pretty** — Tool-status reporter; fix fff index dir on Windows ([`55e8920b`](https://github.com/xynogen/pix-mono/commit/55e8920b))
- **proc** — /proc modal refreshes status and log every second ([`98f0d6fc`](https://github.com/xynogen/pix-mono/commit/98f0d6fc))
- **proc** — /proc opens a process modal with log view, stop, and remove ([`54862060`](https://github.com/xynogen/pix-mono/commit/54862060))
- **runtime** — Add tempDir() and projectDir() path helpers ([`30c96bb3`](https://github.com/xynogen/pix-mono/commit/30c96bb3))
- **runtime** — Run user ! commands via PowerShell on Windows, $SHELL on POSIX ([`92543421`](https://github.com/xynogen/pix-mono/commit/92543421))
- **runtime** — Add per-OS user shell selection ([`ba719372`](https://github.com/xynogen/pix-mono/commit/ba719372))
- **runtime** — Add paste.prompt icon for prompt chips ([`9231c2b8`](https://github.com/xynogen/pix-mono/commit/9231c2b8))
- **runtime** — Per-OS audio and safe-path jobs, voice on Windows ([`1a6482df`](https://github.com/xynogen/pix-mono/commit/1a6482df))
- **runtime** — Exec layer (runTool/spawnTool/runToolSync) and os jobs (openTarget, runGit, readClipboardImage) ([`420aaffb`](https://github.com/xynogen/pix-mono/commit/420aaffb))
- **runtime** — Binary catalog, resolver, downloader and /pix Binaries tab ([`f629039c`](https://github.com/xynogen/pix-mono/commit/f629039c))
- **scripts** — Add Windows PowerShell installer and uninstaller ([`7e26923d`](https://github.com/xynogen/pix-mono/commit/7e26923d))
- **skills** — $ skill picker with local fuzzy match and skills.sh search ([`98d19c7a`](https://github.com/xynogen/pix-mono/commit/98d19c7a))
- **toolbox** — Sort tools by state (enabled, deferred, disabled), then by name ([`44bcc30c`](https://github.com/xynogen/pix-mono/commit/44bcc30c))
- **toolbox** — Tools/MCP tabs and enabled/deferred/disabled states with ctrl hotkeys ([`dbd36495`](https://github.com/xynogen/pix-mono/commit/dbd36495))
- **voice** — Resolve ffmpeg/players via catalog, download ffmpeg on Linux ([`770fa7e4`](https://github.com/xynogen/pix-mono/commit/770fa7e4))

### Fixes

- **ask** — Turn Windows image paths into paste chips ([`dbb17fbf`](https://github.com/xynogen/pix-mono/commit/dbb17fbf))
- **commands** — /clear deletes only Pi's cache, not the whole temp dir ([`f39aa5b0`](https://github.com/xynogen/pix-mono/commit/f39aa5b0))
- **commands** — /clear asks before it deletes the cache ([`3dba35a5`](https://github.com/xynogen/pix-mono/commit/3dba35a5))
- **core** — Show plan mode and plan chips as icons, drop the plan label ([`6f0e26d4`](https://github.com/xynogen/pix-mono/commit/6f0e26d4))
- **core** — Defer optional tools and clean reload behavior ([`7203973d`](https://github.com/xynogen/pix-mono/commit/7203973d))
- **diagnostics** — Show file names, not full paths, in the widget on Windows ([`79e02593`](https://github.com/xynogen/pix-mono/commit/79e02593))
- **display** — Chip Windows image paths, bump 0.2.2, pin in pix-core ([`c5229325`](https://github.com/xynogen/pix-mono/commit/c5229325))
- **footer** — Git status via pix-runtime; warn once when git is missing ([`950263c2`](https://github.com/xynogen/pix-mono/commit/950263c2))
- **graph** — Rebuild graph.html when the renderer changes ([`6b401067`](https://github.com/xynogen/pix-mono/commit/6b401067))
- **graph** — Fade inferred edges, flat edge colors, fix canvas row growth ([`039d8d09`](https://github.com/xynogen/pix-mono/commit/039d8d09))
- **graph** — Load the build pipeline and typescript only on graph build ([`c6780901`](https://github.com/xynogen/pix-mono/commit/c6780901))
- **mcp** — Load the MCP client and recheck only when a server connects or a regex search runs ([`b1012a93`](https://github.com/xynogen/pix-mono/commit/b1012a93))
- **mcp** — Delete unset env vars on test teardown instead of writing "undefined" ([`6f82f123`](https://github.com/xynogen/pix-mono/commit/6f82f123))
- **mcp** — Resolve test home from env in onboarding test ([`6f040fd2`](https://github.com/xynogen/pix-mono/commit/6f040fd2))
- **mcp** — Npm and URL opener via pix-runtime (works with npm.cmd on Windows) ([`09c85595`](https://github.com/xynogen/pix-mono/commit/09c85595))
- **models** — Find Pi managed install when patching out /model ([`bf22112c`](https://github.com/xynogen/pix-mono/commit/bf22112c))
- **pretty** — Cache ViewportText output for each recent width ([`1aed528c`](https://github.com/xynogen/pix-mono/commit/1aed528c))
- **proc** — Skip POSIX-only lifecycle tests on Windows ([`fb59709b`](https://github.com/xynogen/pix-mono/commit/fb59709b))
- **prompts** — Load bundled SOP.md on Windows ([`4d7d6fce`](https://github.com/xynogen/pix-mono/commit/4d7d6fce))
- **runtime** — Skip the WSL powershell.exe test on Windows instead of an early return ([`99ee9886`](https://github.com/xynogen/pix-mono/commit/99ee9886))
- **runtime** — Init retry, binary.json guard, lock errors, process-group kill ([`8a775c7e`](https://github.com/xynogen/pix-mono/commit/8a775c7e))
- **runtime** — Harden config writes, stdin EPIPE, namespace paths, checksums ([`08b5ae7e`](https://github.com/xynogen/pix-mono/commit/08b5ae7e))
- **runtime** — Drop brackets around the selected /pix tab ([`a15a420e`](https://github.com/xynogen/pix-mono/commit/a15a420e))
- **runtime** — Binary.json holds overrides only ([`44c35d7c`](https://github.com/xynogen/pix-mono/commit/44c35d7c))
- **runtime** — One line per row in /pix Binaries tab ([`47c9f7bf`](https://github.com/xynogen/pix-mono/commit/47c9f7bf))
- **runtime** — Find Git Bash in Program Files when it is not on PATH ([`3f7c2e2a`](https://github.com/xynogen/pix-mono/commit/3f7c2e2a))
- **search** — Git recency via pix-runtime; warn once when git is missing ([`8afb35d6`](https://github.com/xynogen/pix-mono/commit/8afb35d6))
- **search** — Prefer Pi's bundled rg ([`63f4c3e8`](https://github.com/xynogen/pix-mono/commit/63f4c3e8))
- **skills** — Remote skill with nested files failed on Windows (Unsafe remote path) ([`92b70b4c`](https://github.com/xynogen/pix-mono/commit/92b70b4c))
- **ssh** — Run ssh/scp/sshpass via pix-runtime; report missing ssh up front ([`de115078`](https://github.com/xynogen/pix-mono/commit/de115078))
- **subagent** — Detect git env via pix-runtime ([`c90b1e59`](https://github.com/xynogen/pix-mono/commit/c90b1e59))
- **sudo** — Run sudo via pix-runtime ([`b7cf09f6`](https://github.com/xynogen/pix-mono/commit/b7cf09f6))
- **toolbox** — Resolve hash-suffixed MCP tool names ([`aa9ba799`](https://github.com/xynogen/pix-mono/commit/aa9ba799))
- **toolbox** — Persist disabled tools so new tools stay active ([`85239005`](https://github.com/xynogen/pix-mono/commit/85239005))
- **update** — Run update commands via pix-runtime (Windows .cmd shims) ([`a5608646`](https://github.com/xynogen/pix-mono/commit/a5608646))
- **update** — Resolve commands via catalog, works without /bin/sh ([`03f3314e`](https://github.com/xynogen/pix-mono/commit/03f3314e))
- **voice** — Show readable device name in dictation widget, bump 0.1.3 ([`caa7cb5a`](https://github.com/xynogen/pix-mono/commit/caa7cb5a))
- **voice** — Keep long microphone names on one line ([`9d07e880`](https://github.com/xynogen/pix-mono/commit/9d07e880))
- **web** — Render search and fetch results as markdown ([`95f20c61`](https://github.com/xynogen/pix-mono/commit/95f20c61))
- **web, pix-mcp** — Web fetches honor io.timeoutSec, mcp caches write atomically ([`705b6a7b`](https://github.com/xynogen/pix-mono/commit/705b6a7b))
- **welcome** — Pi/git checks via pix-runtime; show missing binary in panel ([`6dd1b25b`](https://github.com/xynogen/pix-mono/commit/6dd1b25b))
- Cut ~4.6k system-prompt tokens per turn ([`63b2dede`](https://github.com/xynogen/pix-mono/commit/63b2dede))
- Use .ts relative import specifiers (jiti misses .js first) ([`cf4da9bc`](https://github.com/xynogen/pix-mono/commit/cf4da9bc))
- Import pi-tui Text statically instead of require() in each factory ([`8381753a`](https://github.com/xynogen/pix-mono/commit/8381753a))
- Align tool views and cache graph builds ([`b21f4743`](https://github.com/xynogen/pix-mono/commit/b21f4743))
- Update hono, ip-address and qs in lockfile past advisories ([`e1f3454d`](https://github.com/xynogen/pix-mono/commit/e1f3454d))
- Bump fast-uri and undici overrides past new advisories ([`abfd3fd2`](https://github.com/xynogen/pix-mono/commit/abfd3fd2))
- Resolve home via pix-runtime homeDir() so paths render on Windows ([`38c25f17`](https://github.com/xynogen/pix-mono/commit/38c25f17))

---

## 24 Sep 2026 · 00:36

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20260924-0036">release-20260924-0036</a></sub>

### Breaking changes

- **voice** — Cut speak/transcribe to per-call input; edit models inline ([`2341ea6a`](https://github.com/xynogen/pix-mono/commit/2341ea6a))
  <br>voice.json sttModels/ttsModels are replaced by sttNineRouterModel/ttsNineRouterModel. The speak model, play, and response_format parameters and the transcribe model parameter are gone.
- **voice** — Rename the tts tool to speak ([`a415bace`](https://github.com/xynogen/pix-mono/commit/a415bace))
  <br>the model-facing tool name changes from tts to speak. A collapse setting for tts in pix.json no longer applies.
- **voice** — Move speech tools out of pix-9router into provider-neutral pix-voice ([`32230393`](https://github.com/xynogen/pix-mono/commit/32230393))
  <br>pix-9router 0.7.0 no longer registers transcribe, tts, /stt, or /9router. Install @xynogen/pix-voice and pick the 9router provider to keep the same behavior.
- **web** — Merge /fetch and /search into one /web settings command ([`15ab1124`](https://github.com/xynogen/pix-mono/commit/15ab1124))
  <br>the /fetch and /search commands are removed; use /web.

### Features

- **pretty** — Keep settings modal open and add in-modal choice list ([`ce256992`](https://github.com/xynogen/pix-mono/commit/ce256992))
- **pretty** — Share the color-coded provider picker across /fetch, /search, and /voice ([`64e58c0c`](https://github.com/xynogen/pix-mono/commit/64e58c0c))
- **voice** — Cancel dictation with esc, bump 0.1.1 ([`46ca7206`](https://github.com/xynogen/pix-mono/commit/46ca7206))
- **voice** — Push-to-talk dictation, mic list, language, optional cleanup ([`779daf55`](https://github.com/xynogen/pix-mono/commit/779daf55))
- **web** — Add GLM web search provider ([`776ef55c`](https://github.com/xynogen/pix-mono/commit/776ef55c))

### Fixes

- **9router,pix-voice** — Import pix-data by package; harden dictation ([`74e05fc7`](https://github.com/xynogen/pix-mono/commit/74e05fc7))
- **scripts** — Accept a manual first publish in the version guard ([`46e959d9`](https://github.com/xynogen/pix-mono/commit/46e959d9))
- **subagent** — Show one live row per background agent ([`e03b047d`](https://github.com/xynogen/pix-mono/commit/e03b047d))

---

## 23 Sep 2026 · 11:31

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20260923-1131">release-20260923-1131</a></sub>

### Breaking changes

- **9router** — Remove fetch/search, keep audio tools ([`74f44521`](https://github.com/xynogen/pix-mono/commit/74f44521))
  <br>pix-9router no longer registers fetch or search tools. Use @xynogen/pix-fetch instead.

### Features

- **9router** — Show audio playback state icons ([`ba882696`](https://github.com/xynogen/pix-mono/commit/ba882696))
- **9router** — Add /stt speech-to-text recording command ([`d8f7f035`](https://github.com/xynogen/pix-mono/commit/d8f7f035))
- **9router** — Add persistent model and tts settings ([`255c4dd5`](https://github.com/xynogen/pix-mono/commit/255c4dd5))
- **astgrep** — Structural search and symbol reads across 26 languages ([`1d83eab6`](https://github.com/xynogen/pix-mono/commit/1d83eab6))
- **diagnostics** — Merge pi-lens LSP engine — diagnostics, navigation, dispositions ([`1d7e1453`](https://github.com/xynogen/pix-mono/commit/1d7e1453))
- **fetch** — Add web search and clean tool schemas ([`3c2456c6`](https://github.com/xynogen/pix-mono/commit/3c2456c6))
- **fetch** — Add expandable provider settings ([`0251696f`](https://github.com/xynogen/pix-mono/commit/0251696f))
- **fetch** — Add You.com provider ([`014a3625`](https://github.com/xynogen/pix-mono/commit/014a3625))
- **fetch** — Manage provider keys in fetch settings ([`cb208b06`](https://github.com/xynogen/pix-mono/commit/cb208b06))
- **fetch** — Render provider picker with the pix modal ([`4b98b244`](https://github.com/xynogen/pix-mono/commit/4b98b244))
- **fetch** — Add firecrawl, jina-reader, and ollama providers ([`2edd2996`](https://github.com/xynogen/pix-mono/commit/2edd2996))
- **fetch** — Add You.com fetch provider ([`26578471`](https://github.com/xynogen/pix-mono/commit/26578471))
- **fetch** — Add provider-neutral fetch tool ([`5b216148`](https://github.com/xynogen/pix-mono/commit/5b216148))
- **skills** — Add lint-format skill for per-language lint/format via bash ([`a0551d54`](https://github.com/xynogen/pix-mono/commit/a0551d54))

### Fixes

- **9router** — Honor configured web models ([`0ecdebd6`](https://github.com/xynogen/pix-mono/commit/0ecdebd6))
- **9router** — Show path for saved speech ([`8c3dedfc`](https://github.com/xynogen/pix-mono/commit/8c3dedfc))
- **astgrep** — Use accent for install prompt ([`8aa090f8`](https://github.com/xynogen/pix-mono/commit/8aa090f8))
- **bash** — Show five live output lines ([`dca10162`](https://github.com/xynogen/pix-mono/commit/dca10162))
- **diagnostics** — Move lsp state to widget ([`14fec7f5`](https://github.com/xynogen/pix-mono/commit/14fec7f5))
- **diagnostics** — Move lsp status to footer ([`91571d36`](https://github.com/xynogen/pix-mono/commit/91571d36))
- **fetch** — Clarify provider setup status ([`80f2f80f`](https://github.com/xynogen/pix-mono/commit/80f2f80f))
- **fetch** — Keep provider secrets in environment ([`9037cb28`](https://github.com/xynogen/pix-mono/commit/9037cb28))
- **footer** — Suppress sub-second t/s spike from reasoning lump ([`314fe12f`](https://github.com/xynogen/pix-mono/commit/314fe12f))
- **models** — Persist selected model as default ([`02e15614`](https://github.com/xynogen/pix-mono/commit/02e15614))
- **proc** — Adopt kept orphan processes ([`ba88b3c2`](https://github.com/xynogen/pix-mono/commit/ba88b3c2))
- **scripts** — Load dev packages from local paths ([`04a8b59e`](https://github.com/xynogen/pix-mono/commit/04a8b59e))
- **subagent** — Measure t/s over full generation window ([`c575a6dc`](https://github.com/xynogen/pix-mono/commit/c575a6dc))

---

## 19 Sep 2026 · 16:25

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20260919-1625">release-20260919-1625</a></sub>

### Features

- **runner** — Add proc tool for long-lived process management ([`9d809d96`](https://github.com/xynogen/pix-mono/commit/9d809d96))

### Fixes

- **gate** — Steer a blocked ssh-config read to the ssh info tool ([`4bf2f4c2`](https://github.com/xynogen/pix-mono/commit/4bf2f4c2))
- **ssh** — Force BatchMode on runs without a password so ssh never leaks a tty prompt ([`9078ff9a`](https://github.com/xynogen/pix-mono/commit/9078ff9a))

---

## 18 Sep 2026 · 19:35

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20260918-1935">release-20260918-1935</a></sub>

### Features

- **commands** — /clear also removes $TMPDIR ([`fea9eed7`](https://github.com/xynogen/pix-mono/commit/fea9eed7))
- **env** — Add path param, drop reason from read_env ([`82fad152`](https://github.com/xynogen/pix-mono/commit/82fad152))
- **env** — Add secure environment reader ([`f14e8d41`](https://github.com/xynogen/pix-mono/commit/f14e8d41))
- **gate,pix-nudge** — Split guard vs steer — gate guards privileged auth, nudge steers the rest ([`9bb85a35`](https://github.com/xynogen/pix-mono/commit/9bb85a35))
- **optimizer,pix-prompts** — Adopt ASD-STE100 style ([`20f6855b`](https://github.com/xynogen/pix-mono/commit/20f6855b))
- **pretty** — Wrap long lines in expanded read view instead of clipping ([`bcd7932c`](https://github.com/xynogen/pix-mono/commit/bcd7932c))
- **pretty** — Add top rule to transient message slot; route background diagnostics through it ([`9315dfe8`](https://github.com/xynogen/pix-mono/commit/9315dfe8))
- **pretty** — Standardize tool result chrome ([`b8187404`](https://github.com/xynogen/pix-mono/commit/b8187404))
- **prompts** — Restate a terse prompt in one line before acting ([`14e22e78`](https://github.com/xynogen/pix-mono/commit/14e22e78))
- **scripts** — Link transitive @xynogen dependency closure in dev-link ([`deb97b13`](https://github.com/xynogen/pix-mono/commit/deb97b13))
- **search** — Fill the file-picker overlay background ([`1eb86127`](https://github.com/xynogen/pix-mono/commit/1eb86127))
- **subagent** — Scale widget linger off shared collapse delay ([`bb565166`](https://github.com/xynogen/pix-mono/commit/bb565166))

### Fixes

- **core** — Bump pix-commands pin to ^0.6.6 ([`6249fc29`](https://github.com/xynogen/pix-mono/commit/6249fc29))
- **gate** — Drop duplicate privileged-command warning; single block-reason surface ([`a0bc2d46`](https://github.com/xynogen/pix-mono/commit/a0bc2d46))
- **mcp** — Add getServerCapabilities/readResource to test mock clients ([`21f33b4d`](https://github.com/xynogen/pix-mono/commit/21f33b4d))
- **mcp** — Stop console logs leaking into the TUI ([`bd4f752a`](https://github.com/xynogen/pix-mono/commit/bd4f752a))
- **pretty** — Use neutral password check status ([`8adbbc86`](https://github.com/xynogen/pix-mono/commit/8adbbc86))
- **ui** — Route background diagnostics to transient widget ([`10a630d6`](https://github.com/xynogen/pix-mono/commit/10a630d6))

---

## 13 Sep 2026 · 12:59

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20260913-1259">release-20260913-1259</a></sub>

### Features

- **mcp** — Allow ephemeral env override at connect time ([`e216026d`](https://github.com/xynogen/pix-mono/commit/e216026d))

---

## 12 Sep 2026 · 14:48

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20260912-1448">release-20260912-1448</a></sub>

### Features

- **ssh** — Retry SSH login password 3x like the local-root tool ([`37e85a61`](https://github.com/xynogen/pix-mono/commit/37e85a61))

---

## 12 Sep 2026 · 14:27

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20260912-1427">release-20260912-1427</a></sub>

### Features

- **subagent** — Ring-buffer retention, per-host reload guard, model ambiguity guard ([`e3f2fa0a`](https://github.com/xynogen/pix-mono/commit/e3f2fa0a))

---

## 12 Sep 2026 · 02:12

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20260912-0212">release-20260912-0212</a></sub>

### Features

- **data** — Fall back model cost/ctx from registered Pi models ([`1daa51ea`](https://github.com/xynogen/pix-mono/commit/1daa51ea))
- **prompts** — Add conversational-context tracking rule to SOP ([`a8324abd`](https://github.com/xynogen/pix-mono/commit/a8324abd))
- **runtime** — LLM-friendly IDs (LFID) + graceful subagent stop ([`1ab2d2c1`](https://github.com/xynogen/pix-mono/commit/1ab2d2c1))
- **skills** — Add cicd skill for universal two-stage release pipelines ([`10234b11`](https://github.com/xynogen/pix-mono/commit/10234b11))
- **todo** — Batch status updates + delta-only echo ([`f5471a24`](https://github.com/xynogen/pix-mono/commit/f5471a24))
- **tools** — Batch read/grep/find/ls — N targets in one capped call ([`c8d290b3`](https://github.com/xynogen/pix-mono/commit/c8d290b3))

### Fixes

- **bash** — Collapse CR progress frames in output ([`794095a3`](https://github.com/xynogen/pix-mono/commit/794095a3))
- **welcome** — Clamp banner lines to terminal width ([`50fbb920`](https://github.com/xynogen/pix-mono/commit/50fbb920))

---

## 11 Sep 2026 · 23:29

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20260911-2329">release-20260911-2329</a></sub>

### Features

- **mcp** — Add direct-tools opt-in toggle to /mcp add panel ([`3e5e5d3d`](https://github.com/xynogen/pix-mono/commit/3e5e5d3d))

### Fixes

- **ssh** — Skip password prompt on NOPASSWD hosts ([`05718296`](https://github.com/xynogen/pix-mono/commit/05718296))

---

## 10 Sep 2026 · 00:14

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20260910-0014">release-20260910-0014</a></sub>

### Features

- **mcp** — Add ctrl+x disconnect to close a server connection in panel ([`81789674`](https://github.com/xynogen/pix-mono/commit/81789674))
- **mcp** — Scale connect/tool timeout 3x for slow OAuth round-trips ([`fe20dd48`](https://github.com/xynogen/pix-mono/commit/fe20dd48))
- **mcp** — Per-server requestTimeoutFactor + backoff recovery hint ([`43533b01`](https://github.com/xynogen/pix-mono/commit/43533b01))
- **mcp** — Refresh tools when server metadata changes ([`b5611e2b`](https://github.com/xynogen/pix-mono/commit/b5611e2b))
- **mcp** — Simplify server setup and add editing ([`23f8a068`](https://github.com/xynogen/pix-mono/commit/23f8a068))

### Fixes

- **mcp** — Split panel edit/delete footer hint for consistency ([`b902a04c`](https://github.com/xynogen/pix-mono/commit/b902a04c))
- **mcp** — Wire requestTimeoutMs to bound connect + tool-return waits ([`519c75cd`](https://github.com/xynogen/pix-mono/commit/519c75cd))
- **mcp** — Hang-indent wrap tool descriptions in panel ([`d0698345`](https://github.com/xynogen/pix-mono/commit/d0698345))
- **mcp** — Restart explicit server connections ([`470c20a4`](https://github.com/xynogen/pix-mono/commit/470c20a4))

---

## 6 Sep 2026 · 23:42

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20260906-2342">release-20260906-2342</a></sub>

### Features

- **display** — Render inline chips for editor + transcript; pix-search emits <path> spans ([`c3960018`](https://github.com/xynogen/pix-mono/commit/c3960018))

---

## 6 Sep 2026 · 03:53

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20260906-0353">release-20260906-0353</a></sub>

### Features

- **pretty** — joinColumns split-pane helper; adopt in pix-ask + pix-search ([`10b80b14`](https://github.com/xynogen/pix-mono/commit/10b80b14))
- **pretty,pix-runtime** — Embed modal title in the top border ([`b179be15`](https://github.com/xynogen/pix-mono/commit/b179be15))
- **search** — Icons, type colors, header + syntax-highlighted preview ([`d99810c1`](https://github.com/xynogen/pix-mono/commit/d99810c1))
- **search** — Folder picking + live preview pane in @ modal ([`c22e4f2d`](https://github.com/xynogen/pix-mono/commit/c22e4f2d))
- **search** — @ opens a file-picker overlay modal ([`fa5dafad`](https://github.com/xynogen/pix-mono/commit/fa5dafad))
- **search** — Support spaces in @ query without manual quoting ([`553fe15d`](https://github.com/xynogen/pix-mono/commit/553fe15d))
- Icons on /pix + /update titles; move icon catalog to pix-runtime ([`040b8454`](https://github.com/xynogen/pix-mono/commit/040b8454))

### Fixes

- **search** — Render after picker insert so @path shows immediately ([`34b648e1`](https://github.com/xynogen/pix-mono/commit/34b648e1))

---

## 6 Sep 2026 · 00:53

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20260906-0053">release-20260906-0053</a></sub>

### Features

- **search** — Bundle ripgrep via @vscode/ripgrep; bump fff-node ([`d35778e4`](https://github.com/xynogen/pix-mono/commit/d35778e4))
- **search** — Smarter @ file search with rg + git recency ranking ([`d2e0f4f8`](https://github.com/xynogen/pix-mono/commit/d2e0f4f8))
- **ssh** — Add info action for SSH config discovery ([`e5535374`](https://github.com/xynogen/pix-mono/commit/e5535374))

### Fixes

- **ssh** — ssh_run schema root type:object + scope to remote ([`a525533b`](https://github.com/xynogen/pix-mono/commit/a525533b))
- **sudo** — Scope sudo_run to local root, disambiguate from ssh_run ([`317a258d`](https://github.com/xynogen/pix-mono/commit/317a258d))

---

## 4 Sep 2026 · 15:21

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20260904-1521">release-20260904-1521</a></sub>

### Fixes

- **env** — Load registry per-cwd and support bash parameter-expansion modifiers ([`73a4dc72`](https://github.com/xynogen/pix-mono/commit/73a4dc72))

---

## 3 Sep 2026 · 14:07

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20260903-1407">release-20260903-1407</a></sub>

### Fixes

- **ask** — Preserve partial answers on questionnaire cancel ([`5d9b5908`](https://github.com/xynogen/pix-mono/commit/5d9b5908))

---

## 3 Sep 2026 · 12:19

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20260903-1219">release-20260903-1219</a></sub>

### Features

- **pretty** — Add shared tool-test harness; fix error-row spacing ([`f3809608`](https://github.com/xynogen/pix-mono/commit/f3809608))
- **subagent** — Consolidate control tools into agent_control gateway ([`42d50ffb`](https://github.com/xynogen/pix-mono/commit/42d50ffb))

---

## 2 Sep 2026 · 11:24

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20260902-1124">release-20260902-1124</a></sub>

### Fixes

- **9router** — Use ioTimeoutSignal instead of hardcoded 8s refresh timeout (#16) ([`a07212b8`](https://github.com/xynogen/pix-mono/commit/a07212b8))

---

## 2 Sep 2026 · 09:31

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20260902-0931">release-20260902-0931</a></sub>

### Features

- **hunk** — Add live Hunk diff-review bridge; standardize tool-result framing ([`703f4e95`](https://github.com/xynogen/pix-mono/commit/703f4e95))

---

## 31 Aug 2026 · 17:20

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20260831-1720">release-20260831-1720</a></sub>

### Features

- **9router** — Add refreshModels and non-blocking startup registration (#15) ([`3470f1c1`](https://github.com/xynogen/pix-mono/commit/3470f1c1))
- **models** — Reload model picker in place ([`de991ed3`](https://github.com/xynogen/pix-mono/commit/de991ed3))

---

## 29 Aug 2026 · 22:16

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20260829-2216">release-20260829-2216</a></sub>

### Fixes

- **pretty** — Dim gate-overlay values; drop RTK always-on prompt ([`e1d54cf5`](https://github.com/xynogen/pix-mono/commit/e1d54cf5))

---

## 29 Aug 2026 · 15:58

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20260829-1558">release-20260829-1558</a></sub>

### Fixes

- **scripts** — Improve distro setup UX ([`a3dbd0a0`](https://github.com/xynogen/pix-mono/commit/a3dbd0a0))

---

## 28 Aug 2026 · 12:51

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20260828-1251">release-20260828-1251</a></sub>

### Features

- **ssh** — Add file transfers ([`d6c82539`](https://github.com/xynogen/pix-mono/commit/d6c82539))

---

## 27 Aug 2026 · 21:44

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20260827-2144">release-20260827-2144</a></sub>

### Fixes

- **9router,pix-commands,pix-models** — Drop avoidable shell-outs ([`5c3c6c45`](https://github.com/xynogen/pix-mono/commit/5c3c6c45))

---

## 27 Aug 2026 · 17:50

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20260827-1750">release-20260827-1750</a></sub>

### Fixes

- **models** — Patch /model for Pi's bundled build layout + release bumps ([`b8291345`](https://github.com/xynogen/pix-mono/commit/b8291345))

---

## 26 Aug 2026 · 00:57

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20260826-0057">release-20260826-0057</a></sub>

### Features

- **graph** — Native-TS code knowledge graph with graph tool + skill ([`154376be`](https://github.com/xynogen/pix-mono/commit/154376be))

---

## 25 Aug 2026 · 14:07

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20260825-1407">release-20260825-1407</a></sub>

### Features

- **todo** — Kanban table render + optional ordered sequencing ([`6c03188e`](https://github.com/xynogen/pix-mono/commit/6c03188e))

---

## 24 Aug 2026 · 03:09

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20260824-0309">release-20260824-0309</a></sub>

### Features

- **commands** — /btw --ctx and config-scaled widget linger ([`0dbd1730`](https://github.com/xynogen/pix-mono/commit/0dbd1730))

### Fixes

- **pretty** — Uncap termW for full-width frames on ultrawide terminals ([`4281bb50`](https://github.com/xynogen/pix-mono/commit/4281bb50))

---

## 24 Aug 2026 · 01:36

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20260824-0136">release-20260824-0136</a></sub>

### Features

- **mcp** — Migrate to MCP SDK v2 + delete server from panel ([`6bfef019`](https://github.com/xynogen/pix-mono/commit/6bfef019))
- **pretty** — Render === label === separators as section dividers ([`11be7eb0`](https://github.com/xynogen/pix-mono/commit/11be7eb0))
- **pretty** — Regex-aware match highlight, glob highlight, ls file coloring ([`f7789369`](https://github.com/xynogen/pix-mono/commit/f7789369))

### Fixes

- **tools** — Color only tool name in headers, uniform subagent stat tail ([`825dfc0a`](https://github.com/xynogen/pix-mono/commit/825dfc0a))

---

## 22 Aug 2026 · 21:39

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20260822-2139">release-20260822-2139</a></sub>

### Features

- **core** — Enforce public extension boundaries ([`03fefc72`](https://github.com/xynogen/pix-mono/commit/03fefc72))

### Fixes

- **subagent** — Dispose manager state on reload ([`7898785d`](https://github.com/xynogen/pix-mono/commit/7898785d))

---

## 18 Aug 2026 · 12:32

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20260818-1232">release-20260818-1232</a></sub>

### Features

- **runtime** — Add configurable modal sizing ([`1efce1a7`](https://github.com/xynogen/pix-mono/commit/1efce1a7))

### Fixes

- **subagent** — Separate live row stats ([`370f1150`](https://github.com/xynogen/pix-mono/commit/370f1150))

---

## 17 Aug 2026 · 16:09

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20260817-1609">release-20260817-1609</a></sub>

### Fixes

- **ssh** — Clarify Windows shell limitations ([`d5607f15`](https://github.com/xynogen/pix-mono/commit/d5607f15))

---

## 17 Aug 2026 · 10:22

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20260817-1022">release-20260817-1022</a></sub>

### Fixes

- **ssh** — Resolve SSH config aliases for prompts ([`75ae4697`](https://github.com/xynogen/pix-mono/commit/75ae4697))

---

## 13 Aug 2026 · 23:52

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20260813-2352">release-20260813-2352</a></sub>

### Fixes

- **ssh** — Never auto-approve privileged commands ([`6be7b569`](https://github.com/xynogen/pix-mono/commit/6be7b569))

---

## 13 Aug 2026 · 09:03

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20260813-0903">release-20260813-0903</a></sub>

### Features

- **mcp** — Render TOON tool results as JSON ([`a6a1194c`](https://github.com/xynogen/pix-mono/commit/a6a1194c))

---

## 13 Aug 2026 · 01:21

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20260813-0121">release-20260813-0121</a></sub>

### Features

- **env** — Warn on inject popup, honour AFK/YOLO, document scope ([`5de96ead`](https://github.com/xynogen/pix-mono/commit/5de96ead))
- **nudge** — Nudge bash ssh/sudo toward ssh_run/sudo_run ([`3af28063`](https://github.com/xynogen/pix-mono/commit/3af28063))

### Fixes

- **gate** — Block reads of live .env, allow .env.example ([`ed40d84c`](https://github.com/xynogen/pix-mono/commit/ed40d84c))
- **pretty** — Per-line + render-output memo in ViewportText; fix invalidate serving stale output ([`58554598`](https://github.com/xynogen/pix-mono/commit/58554598))

---

## 12 Aug 2026 · 21:41

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20260812-2141">release-20260812-2141</a></sub>

### Features

- **env** — Broker .env secrets to tools via gated $KEY injection ([`4e7695f3`](https://github.com/xynogen/pix-mono/commit/4e7695f3))
- **ssh** — ssh_run — remote command over SSH (key/password auth, ControlMaster reuse, remote sudo) ([`1fa7c2a6`](https://github.com/xynogen/pix-mono/commit/1fa7c2a6))

### Fixes

- **pretty** — Memoize ViewportText render to cut per-frame recompute ([`5da0fc88`](https://github.com/xynogen/pix-mono/commit/5da0fc88))

---

## 12 Aug 2026 · 20:17

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20260812-2017">release-20260812-2017</a></sub>

### Fixes

- **pretty** — Fit tools to Pi viewport ([`67844eca`](https://github.com/xynogen/pix-mono/commit/67844eca))

---

## 11 Aug 2026 · 06:35

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20260811-0635">release-20260811-0635</a></sub>

### Features

- **commands** — Add /yolo unattended mode with safety rails ([`60de0a1e`](https://github.com/xynogen/pix-mono/commit/60de0a1e))

---

## 11 Aug 2026 · 05:37

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20260811-0537">release-20260811-0537</a></sub>

### Features

- **runtime** — Notify herdr on blocked agent state ([`1f3381a5`](https://github.com/xynogen/pix-mono/commit/1f3381a5))
- **runtime** — HERDR agent-state coordinator ([`3e78dbd5`](https://github.com/xynogen/pix-mono/commit/3e78dbd5))
- Wire agent-state consumers, AFK mode, collapsed-row grammar + version ripple ([`50e6565f`](https://github.com/xynogen/pix-mono/commit/50e6565f))

---

## 10 Aug 2026 · 11:33

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20260810-1133">release-20260810-1133</a></sub>

### Features

- **pretty** — Add dotJoin helper + status-tinted ruleFrame ([`5ce67a41`](https://github.com/xynogen/pix-mono/commit/5ce67a41))

### Fixes

- **bash** — Correct collapsed error spacing in bash test ([`3680ea96`](https://github.com/xynogen/pix-mono/commit/3680ea96))
- **bash** — Collapse failed command results (#12) ([`804d65c5`](https://github.com/xynogen/pix-mono/commit/804d65c5))
- **bash, pix-ls, pix-find, pix-grep, pix-sudo** — Compact single-line results to one line ([`d4085950`](https://github.com/xynogen/pix-mono/commit/d4085950))
- **mcp** — Clarify listed service routing ([`3407e361`](https://github.com/xynogen/pix-mono/commit/3407e361))
- **read, pix-edit, pix-write, pix-ls, pix-find, pix-grep** — Collapse thrown tool errors ([`c8f5e3d3`](https://github.com/xynogen/pix-mono/commit/c8f5e3d3))

---

## 9 Aug 2026 · 21:43

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20260809-2143">release-20260809-2143</a></sub>

### Fixes

- **mcp** — Isolate tests via --isolate, drop per-file spawn runner ([`2d308c9f`](https://github.com/xynogen/pix-mono/commit/2d308c9f))
- **pretty** — Width-normalize marker glyphs so wide icons keep column alignment ([`535eb533`](https://github.com/xynogen/pix-mono/commit/535eb533))
- **subagent** — Keep running background-agent widget alive across turns ([`3451851d`](https://github.com/xynogen/pix-mono/commit/3451851d))

---

## 9 Aug 2026 · 04:11

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20260809-0411">release-20260809-0411</a></sub>

### Features

- **skills** — Add harden skill for project static-analysis hardening ([`a9f5052d`](https://github.com/xynogen/pix-mono/commit/a9f5052d))

---

## 9 Aug 2026 · 02:41

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20260809-0241">release-20260809-0241</a></sub>

### Features

- **mcp, pix-runtime** — Add MCP server flow and harden compaction ([`c3441c8f`](https://github.com/xynogen/pix-mono/commit/c3441c8f))

### Fixes

- **mcp** — Bind OAuth callback to 127.0.0.1; fix stale redirect test ([`a9eb12a9`](https://github.com/xynogen/pix-mono/commit/a9eb12a9))
- **mcp** — Bind OAuth callback to 127.0.0.1 and auto-complete auth ([`ac45acdc`](https://github.com/xynogen/pix-mono/commit/ac45acdc))
- **models** — Use provider contextWindow with modelgrep fallback ([`a765018b`](https://github.com/xynogen/pix-mono/commit/a765018b))

---

## 8 Aug 2026 · 01:02

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20260808-0102">release-20260808-0102</a></sub>

### Fixes

- **core** — Defer resume nudge so steer queued during compaction runs first ([`84ca30b3`](https://github.com/xynogen/pix-mono/commit/84ca30b3))

---

## 7 Aug 2026 · 13:02

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20260807-1302">release-20260807-1302</a></sub>

### Features

- **mcp** — Colorize TOON tool results ([`141882fe`](https://github.com/xynogen/pix-mono/commit/141882fe))

### Fixes

- **ask** — Inject clipboard reader to deflake Ctrl+V test ([`d5f654b8`](https://github.com/xynogen/pix-mono/commit/d5f654b8))

---

## 7 Aug 2026 · 10:43

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20260807-1043">release-20260807-1043</a></sub>

### Features

- **core** — Guard compaction resume against loops and in-flight prompts ([`9cb3f2da`](https://github.com/xynogen/pix-mono/commit/9cb3f2da))
- **mcp** — Syntax-highlight JSON in call args and tool results ([`fbcef2aa`](https://github.com/xynogen/pix-mono/commit/fbcef2aa))
- **mcp** — Auto-collapse tool results to a summary row + line-cap call args ([`0708efef`](https://github.com/xynogen/pix-mono/commit/0708efef))
- **mcp** — Cap collapsed tool output at MAX_PREVIEW_LINES with +N note ([`6bf40b29`](https://github.com/xynogen/pix-mono/commit/6bf40b29))
- **pretty** — Shared ruleFrame for consistent tool output framing ([`cfec5800`](https://github.com/xynogen/pix-mono/commit/cfec5800))
- **pretty** — Add formatJson (parse+reindent, wrap, line/char caps) ([`e648f500`](https://github.com/xynogen/pix-mono/commit/e648f500))
- **skills** — Add composio-mcp skill ([`b9fade79`](https://github.com/xynogen/pix-mono/commit/b9fade79))

### Fixes

- **gate** — Stop Object.keys matching as a .key file path ([`3782f28e`](https://github.com/xynogen/pix-mono/commit/3782f28e))
- **mcp** — Use shared rule() for result separator ([`a057b92a`](https://github.com/xynogen/pix-mono/commit/a057b92a))
- **mcp** — Stop render/invalidate loop that pinned CPU at 100% ([`b57a17df`](https://github.com/xynogen/pix-mono/commit/b57a17df))
- **mcp** — Highlight truncated JSON previews + shape mega-lines ([`256c93b0`](https://github.com/xynogen/pix-mono/commit/256c93b0))
- **pretty** — Bail highlighter to plain on mega-lines (MAX_HL_LINE_CHARS) ([`3b20c69b`](https://github.com/xynogen/pix-mono/commit/3b20c69b))

---

## 6 Aug 2026 · 19:54

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20260806-1954">release-20260806-1954</a></sub>

### Features

- **commands** — Thinking capture + rich /btw widget; extract shared widget-format to pix-pretty ([`686d7827`](https://github.com/xynogen/pix-mono/commit/686d7827))
- **pretty** — Add status.* icon family; route hardcoded status glyphs through it ([`e3104b16`](https://github.com/xynogen/pix-mono/commit/e3104b16))

---

## 5 Aug 2026 · 15:55

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20260805-1555">release-20260805-1555</a></sub>

### Features

- **runtime** — Lower compaction floor to 25k, expand minimumTokens picker ([`6efe1c2e`](https://github.com/xynogen/pix-mono/commit/6efe1c2e))

---

## 4 Aug 2026 · 13:31

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20260804-1331">release-20260804-1331</a></sub>

### Features

- **ask** — Capture clipboard images via Ctrl+V in freeform editor ([`81ae0153`](https://github.com/xynogen/pix-mono/commit/81ae0153))
- **ask** — Always-available manual input with paste chips ([`b43f1988`](https://github.com/xynogen/pix-mono/commit/b43f1988))
- **core** — Add minimum compaction token floor ([`6858e08e`](https://github.com/xynogen/pix-mono/commit/6858e08e))
- **core** — Custom auto-compaction with own prompt, % trigger, and resume ([`2fa0b28d`](https://github.com/xynogen/pix-mono/commit/2fa0b28d))

### Fixes

- **ask** — Resolve paste-image key via KeybindingsManager, not raw byte ([`a7750c12`](https://github.com/xynogen/pix-mono/commit/a7750c12))
- **ask** — Wrap expanded pastes in <paste> boundaries ([`e108c5ff`](https://github.com/xynogen/pix-mono/commit/e108c5ff))
- **models** — Align cost column to widest cost string ([`79df056d`](https://github.com/xynogen/pix-mono/commit/79df056d))
- **runtime** — Widen compaction trigger picker to start at 5% ([`bb5924f3`](https://github.com/xynogen/pix-mono/commit/bb5924f3))
- Override vulnerable transitive dependencies ([`61da59bb`](https://github.com/xynogen/pix-mono/commit/61da59bb))
- Add missing commas in fetch.ts parameters ([`0ba9e4e6`](https://github.com/xynogen/pix-mono/commit/0ba9e4e6))
- Remove duplicate Type.Number and resolve parse errors ([`d811492d`](https://github.com/xynogen/pix-mono/commit/d811492d))
- Make 'format' parameter optional in 'fetch' tool ([`4536ff8d`](https://github.com/xynogen/pix-mono/commit/4536ff8d))
- Make 'format' parameter optional in 'fetch' tool ([`e258bfea`](https://github.com/xynogen/pix-mono/commit/e258bfea))

---

## 3 Aug 2026 · 14:45

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20260803-1445">release-20260803-1445</a></sub>

### Features

- **mcp** — Unify oauth in mcp panel ([`33c92231`](https://github.com/xynogen/pix-mono/commit/33c92231))

### Fixes

- **display** — Normalize late thinking blocks ([`4b349df4`](https://github.com/xynogen/pix-mono/commit/4b349df4))
- **gate** — Ignore jq key selector in path guard ([`95d49198`](https://github.com/xynogen/pix-mono/commit/95d49198))
- **models** — Simplify picker controls ([`0e052fd3`](https://github.com/xynogen/pix-mono/commit/0e052fd3))

---

## 3 Aug 2026 · 00:42

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20260803-0042">release-20260803-0042</a></sub>

### Features

- **runtime** — Add shared network timeout ([`526aab2c`](https://github.com/xynogen/pix-mono/commit/526aab2c))

### Fixes

- **repo** — Exclude isolated MCP tests from watch mode ([`564e3e4a`](https://github.com/xynogen/pix-mono/commit/564e3e4a))

---

## 29 Jul 2026 · 18:10

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20260729-1810">release-20260729-1810</a></sub>

### Features

- **core** — Respect $SHELL for user ! commands ([`008eac20`](https://github.com/xynogen/pix-mono/commit/008eac20))

---

## 29 Jul 2026 · 16:12

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20260729-1612">release-20260729-1612</a></sub>

### Features

- **pretty** — Height-aware modal overlays with pagination, diff tints, countdown urgency ([`1e83eed1`](https://github.com/xynogen/pix-mono/commit/1e83eed1))
- **pretty** — Add bounded modal layout primitives ([`682f1485`](https://github.com/xynogen/pix-mono/commit/682f1485))

### Fixes

- **pretty** — Preserve modal text contrast ([`37952672`](https://github.com/xynogen/pix-mono/commit/37952672))

---

## 27 Jul 2026 · 10:44

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20260727-1044">release-20260727-1044</a></sub>

### Fixes

- **pretty** — Cap permission overlays at terminal height ([`6589fe28`](https://github.com/xynogen/pix-mono/commit/6589fe28))

---

## 26 Jul 2026 · 20:22

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20260726-2022">release-20260726-2022</a></sub>

### Fixes

- **runtime** — Restore settings frame and rename guardrails ([`3ae9db2c`](https://github.com/xynogen/pix-mono/commit/3ae9db2c))

---

## 26 Jul 2026 · 19:34

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20260726-1934">release-20260726-1934</a></sub>

### Breaking changes

- **runtime** — Pix-data becomes pure model-data; runtime owns config ([`5746d6a4`](https://github.com/xynogen/pix-mono/commit/5746d6a4))

### Fixes

- Declare @xynogen/pix-runtime dep in pretty/gate/9router/sudo ([`d33e90cb`](https://github.com/xynogen/pix-mono/commit/d33e90cb))

---

## 26 Jul 2026 · 18:10

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20260726-1810">release-20260726-1810</a></sub>

### Features

- **subagent** — agent_result turns param for last-N-turn retrieval ([`f232302b`](https://github.com/xynogen/pix-mono/commit/f232302b))

---

## 26 Jul 2026 · 17:19

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20260726-1719">release-20260726-1719</a></sub>

### Features

- Add pix-runtime shared config layer ([`642682c7`](https://github.com/xynogen/pix-mono/commit/642682c7))

### Fixes

- **ci** — Restore GitHub-hosted runner ([`f2b38352`](https://github.com/xynogen/pix-mono/commit/f2b38352))
- **optimizer** — Recognize Kitty-protocol arrow/escape keys in /optimizer overlay ([`68f2e84f`](https://github.com/xynogen/pix-mono/commit/68f2e84f))
- **sdk** — Support Pi model runtime API ([`a3fe10b8`](https://github.com/xynogen/pix-mono/commit/a3fe10b8))
- **tui** — Support Kitty keyboard protocol across overlays ([`0f875932`](https://github.com/xynogen/pix-mono/commit/0f875932))
- Preserve terminal backgrounds in rendered output ([`8b5e0919`](https://github.com/xynogen/pix-mono/commit/8b5e0919))

---

## 24 Jul 2026 · 12:11

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20260724-1211">release-20260724-1211</a></sub>

### Features

- Unify Pix visuals with active theme ([`7270e8cf`](https://github.com/xynogen/pix-mono/commit/7270e8cf))

---

## 24 Jul 2026 · 10:35

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20260724-1035">release-20260724-1035</a></sub>

### Fixes

- **display** — Reset image paste classification ([`bab54575`](https://github.com/xynogen/pix-mono/commit/bab54575))

---

## 24 Jul 2026 · 02:28

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20260724-0228">release-20260724-0228</a></sub>

### Fixes

- **9router** — Handle capabilities nesting from 9router v1 API ([`6f16f558`](https://github.com/xynogen/pix-mono/commit/6f16f558))
- **pretty** — Make render tests deterministic across concurrent files ([`29bb9d0c`](https://github.com/xynogen/pix-mono/commit/29bb9d0c))

---

## 24 Jul 2026 · 01:28

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20260724-0128">release-20260724-0128</a></sub>

### Features

- **ci** — Add agent-readable static analysis gate ([`e39b5777`](https://github.com/xynogen/pix-mono/commit/e39b5777))

### Fixes

- **ci** — Isolate version guard regression test ([`cd1c0b40`](https://github.com/xynogen/pix-mono/commit/cd1c0b40))
- **ci** — Only flag packages whose version was bumped ([`c1b334f9`](https://github.com/xynogen/pix-mono/commit/c1b334f9))
- **deps** — Patch controllable security advisories ([`ba2153e0`](https://github.com/xynogen/pix-mono/commit/ba2153e0))
- **skills** — Refine remote search results ([`bc2df96d`](https://github.com/xynogen/pix-mono/commit/bc2df96d))

---

## 23 Jul 2026 · 09:42

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20260723-0942">release-20260723-0942</a></sub>

### Fixes

- **skills** — Organize remote loader imports ([`7c043fa7`](https://github.com/xynogen/pix-mono/commit/7c043fa7))

---

## 23 Jul 2026 · 09:41

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20260723-0941">release-20260723-0941</a></sub>

### Features

- **skills** — Add remote Skills.sh loading ([`126894b0`](https://github.com/xynogen/pix-mono/commit/126894b0))
- **skills** — Expand UI design guidance ([`ee9f2dab`](https://github.com/xynogen/pix-mono/commit/ee9f2dab))

---

## 22 Jul 2026 · 16:09

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20260722-1609">release-20260722-1609</a></sub>

### Features

- **mcp** — Add token-efficient MCP gateway package ([`638c8255`](https://github.com/xynogen/pix-mono/commit/638c8255))

### Fixes

- **btw** — Guard card flush against stale/disposed contexts ([`08168ba2`](https://github.com/xynogen/pix-mono/commit/08168ba2))
- **display** — Keep editor cursor visible in restyleMarkers (#8) ([`055c3010`](https://github.com/xynogen/pix-mono/commit/055c3010))
- **themes** — Use distinct green for thinkingLow across all themes ([`0c81348f`](https://github.com/xynogen/pix-mono/commit/0c81348f))

---

## 19 Jul 2026 · 19:09

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20260719-1909">release-20260719-1909</a></sub>

### Fixes

- **display** — Preserve code frames across subagents ([`19d79c3f`](https://github.com/xynogen/pix-mono/commit/19d79c3f))

---

## 19 Jul 2026 · 03:20

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20260719-0320">release-20260719-0320</a></sub>

### Fixes

- **core** — Sync bundled package versions ([`9cf42d0e`](https://github.com/xynogen/pix-mono/commit/9cf42d0e))

---

## 19 Jul 2026 · 03:16

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20260719-0316">release-20260719-0316</a></sub>

### Fixes

- **display** — Simplify code block framing ([`2481fb4f`](https://github.com/xynogen/pix-mono/commit/2481fb4f))
- **optimizer** — Use portable capability checks ([`d46ab308`](https://github.com/xynogen/pix-mono/commit/d46ab308))

---

## 19 Jul 2026 · 01:32

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20260719-0132">release-20260719-0132</a></sub>

### Fixes

- **todo** — Align and accent checklist cards ([`86d2db40`](https://github.com/xynogen/pix-mono/commit/86d2db40))
- **ui** — Align compact tool result rows ([`35fa39ae`](https://github.com/xynogen/pix-mono/commit/35fa39ae))

---

## 19 Jul 2026 · 00:10

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20260719-0010">release-20260719-0010</a></sub>

### Features

- **9router** — Summarize transcription results ([`7ba20211`](https://github.com/xynogen/pix-mono/commit/7ba20211))
- **9router** — Summarize fetch and search results ([`0cb0e5b2`](https://github.com/xynogen/pix-mono/commit/0cb0e5b2))
- **9router** — Add compact result renderer ([`a68caf1f`](https://github.com/xynogen/pix-mono/commit/a68caf1f))
- **subagent** — Compact utility tool results ([`96f49a6c`](https://github.com/xynogen/pix-mono/commit/96f49a6c))
- **subagent** — Unify terminal agent rows ([`d3ff5c9e`](https://github.com/xynogen/pix-mono/commit/d3ff5c9e))
- **subagent** — Compact terminal notifications ([`7c2fada4`](https://github.com/xynogen/pix-mono/commit/7c2fada4))
- **sudo** — Compact completed root commands ([`3940c8d4`](https://github.com/xynogen/pix-mono/commit/3940c8d4))
- **tools** — Collapse structured errors ([`68a0b4d7`](https://github.com/xynogen/pix-mono/commit/68a0b4d7))

### Fixes

- **data** — Restore expanded collapsed cards ([`abee9f6d`](https://github.com/xynogen/pix-mono/commit/abee9f6d))
- **skills** — Keep implementation plans local ([`9f2dbd6d`](https://github.com/xynogen/pix-mono/commit/9f2dbd6d))
- **todo** — Render immutable expandable results ([`89bea07f`](https://github.com/xynogen/pix-mono/commit/89bea07f))
- **tools** — Refresh expanded previews ([`4a74373e`](https://github.com/xynogen/pix-mono/commit/4a74373e))
- **tools** — Reopen collapsed command results ([`a11cb0e7`](https://github.com/xynogen/pix-mono/commit/a11cb0e7))
- **ui** — Restore expanded skill and agent prompts ([`55c5c8d5`](https://github.com/xynogen/pix-mono/commit/55c5c8d5))

---

## 17 Jul 2026 · 23:43

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20260717-2343">release-20260717-2343</a></sub>

### Fixes

- **pretty** — Align collapsed tool rows ([`c80126a9`](https://github.com/xynogen/pix-mono/commit/c80126a9))

---

## 17 Jul 2026 · 23:33

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20260717-2333">release-20260717-2333</a></sub>

### Features

- **tools** — Unify collapsed result rows ([`06a7faef`](https://github.com/xynogen/pix-mono/commit/06a7faef))

---

## 17 Jul 2026 · 15:21

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20260717-1521">release-20260717-1521</a></sub>

### Features

- **display** — Frame assistant code blocks ([`df3244af`](https://github.com/xynogen/pix-mono/commit/df3244af))

### Fixes

- **skills** — Make skill loading deliberate ([`47b9fc96`](https://github.com/xynogen/pix-mono/commit/47b9fc96))

---

## 17 Jul 2026 · 11:13

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20260717-1113">release-20260717-1113</a></sub>

### Features

- **btw** — Add concurrent side questions ([`f60e7546`](https://github.com/xynogen/pix-mono/commit/f60e7546))

---

## 16 Jul 2026 · 14:24

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20260716-1424">release-20260716-1424</a></sub>

### Features

- **scripts** — Add graph pattern analyzer ([`f1fc92b5`](https://github.com/xynogen/pix-mono/commit/f1fc92b5))
- **skills** — Improve discovery and resource UX ([`bcc4eb46`](https://github.com/xynogen/pix-mono/commit/bcc4eb46))
- **skills** — Check skills before tasks ([`49add864`](https://github.com/xynogen/pix-mono/commit/49add864))

### Fixes

- **prompts** — Offer isolated dependency installs ([`8948edd4`](https://github.com/xynogen/pix-mono/commit/8948edd4))
- **skills** — Truncate full instruction previews ([`cddffb88`](https://github.com/xynogen/pix-mono/commit/cddffb88))
- **subagent** — Enforce isolated delegation defaults ([`0aee9484`](https://github.com/xynogen/pix-mono/commit/0aee9484))

---

## 14 Jul 2026 · 04:34

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20260714-0434">release-20260714-0434</a></sub>

### Fixes

- **subagent** — Default thinking effort to medium ([`8b787f3d`](https://github.com/xynogen/pix-mono/commit/8b787f3d))

---

## 13 Jul 2026 · 20:10

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20260713-2010">release-20260713-2010</a></sub>

### Fixes

- **subagent** — Clarify agent info choices ([`5fbdc33b`](https://github.com/xynogen/pix-mono/commit/5fbdc33b))
- **tools** — Guide enum parameter choices ([`6415eddb`](https://github.com/xynogen/pix-mono/commit/6415eddb))

---

## 14 Jul 2026 · 02:31

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20260714-0231">release-20260714-0231</a></sub>

### Features

- **prompts** — Cap injected repo directive files at 16KB ([`764085ad`](https://github.com/xynogen/pix-mono/commit/764085ad))
- **subagent** — Add on-demand agent discovery ([`b1408d29`](https://github.com/xynogen/pix-mono/commit/b1408d29))

### Fixes

- **tools** — Reduce default output volume ([`48f3440f`](https://github.com/xynogen/pix-mono/commit/48f3440f))

---

## 13 Jul 2026 · 15:38

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20260713-1538">release-20260713-1538</a></sub>

### Features

- **thinking** — Add consistent level controls and colors ([`4fd0449c`](https://github.com/xynogen/pix-mono/commit/4fd0449c))
- **update** — Auto-relaunch pi in the same terminal after update ([`f6e9e4fb`](https://github.com/xynogen/pix-mono/commit/f6e9e4fb))

### Fixes

- **subagent** — Deliver bg-agent completion nudge via steer, not followUp ([`03f09029`](https://github.com/xynogen/pix-mono/commit/03f09029))

---

## 13 Jul 2026 · 03:59

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20260713-0359">release-20260713-0359</a></sub>

### Fixes

- **prompts** — Stop duplicate project instructions ([`14209cd3`](https://github.com/xynogen/pix-mono/commit/14209cd3))
- **prompts** — Stop double-injecting AGENTS.md + trim SOP (~4k tok/turn) ([`4ce5254d`](https://github.com/xynogen/pix-mono/commit/4ce5254d))

---

## 13 Jul 2026 · 03:31

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20260713-0331">release-20260713-0331</a></sub>

### Fixes

- **footer** — Support current LSP status format ([`07bd1894`](https://github.com/xynogen/pix-mono/commit/07bd1894))
- **subagent** — Show task prompt in agent calls ([`fcaaebad`](https://github.com/xynogen/pix-mono/commit/fcaaebad))
- **sudo** — Retry password validation in overlay ([`2ea22247`](https://github.com/xynogen/pix-mono/commit/2ea22247))

---

## 10 Jul 2026 · 15:13

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20260710-1513">release-20260710-1513</a></sub>

### Features

- **subagent** — Default agents to background ([`29ccc67d`](https://github.com/xynogen/pix-mono/commit/29ccc67d))

---

## 10 Jul 2026 · 07:13

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20260710-0713">release-20260710-0713</a></sub>

### Fixes

- **ci** — Retain bundled npm for provenance ([`6c6d1f10`](https://github.com/xynogen/pix-mono/commit/6c6d1f10))

---

## 10 Jul 2026 · 14:06

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20260710-1406">release-20260710-1406</a></sub>

### Fixes

- **ci** — Preserve release tag match pattern ([`0bd0b8b6`](https://github.com/xynogen/pix-mono/commit/0bd0b8b6))

---

## 10 Jul 2026 · 14:00

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20260710-1400">release-20260710-1400</a></sub>

### Features

- **ci** — Add pre-publish version check to catch stale versions ([`80491bfb`](https://github.com/xynogen/pix-mono/commit/80491bfb))

### Fixes

- **models** — Support current builtin model command ([`1adccef3`](https://github.com/xynogen/pix-mono/commit/1adccef3))

---

## 4 Jul 2026 · 22:00

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20260704-2200">release-20260704-2200</a></sub>

### Fixes

- **subagent** — Hide foreground agents from widget to avoid duplicate status ([`6df62e27`](https://github.com/xynogen/pix-mono/commit/6df62e27))

---

## 4 Jul 2026 · 21:36

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20260704-2136">release-20260704-2136</a></sub>

### Features

- **models** — Add fuzzy matching by model family + version digits ([`d7b32a52`](https://github.com/xynogen/pix-mono/commit/d7b32a52))
- **subagent** — Show full context usage, speed, and compact tool count ([`d92fa645`](https://github.com/xynogen/pix-mono/commit/d92fa645))

---

## 3 Jul 2026 · 17:14

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20260703-1714">release-20260703-1714</a></sub>

### Fixes

- Bump pix-core dep ranges for pix-data & pix-pretty, fix icon-persist test ([`30c946bc`](https://github.com/xynogen/pix-mono/commit/30c946bc))

---

## 3 Jul 2026 · 14:55

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20260703-1455">release-20260703-1455</a></sub>

### Fixes

- Align pix-core dep ranges for pix-pretty and pix-todo ([`bf5deb55`](https://github.com/xynogen/pix-mono/commit/bf5deb55))
- Bump pix-subagent version to 0.4.0 to align with pix-core dep range ([`41e82443`](https://github.com/xynogen/pix-mono/commit/41e82443))

---

## 3 Jul 2026 · 14:44

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20260703-1444">release-20260703-1444</a></sub>

### Features

- **subagent** — Show context% instead of token count, skip fg widget linger ([`52d18faa`](https://github.com/xynogen/pix-mono/commit/52d18faa))
- **subagent** — Restore foreground/background modes with inline streaming ([`9e499685`](https://github.com/xynogen/pix-mono/commit/9e499685))
- **subagent,pretty,footer** — Icon catalog for turns/tools/tokens, polymorphic agent_steer stop, SOP project ownership ([`88d000da`](https://github.com/xynogen/pix-mono/commit/88d000da))
- **todo** — Add skip-guard on done and turn-based reminder ([`71fd41de`](https://github.com/xynogen/pix-mono/commit/71fd41de))

### Fixes

- **icon-catalog** — Use correct nerd font codepoint for tools icon ([`3ba6e7f7`](https://github.com/xynogen/pix-mono/commit/3ba6e7f7))
- **lint** — Eliminate all noNonNullAssertion warnings in test files ([`6ac6deca`](https://github.com/xynogen/pix-mono/commit/6ac6deca))
- **lint** — Sort imports in pix-subagent to satisfy biome ci ([`ff218046`](https://github.com/xynogen/pix-mono/commit/ff218046))
- **test** — Isolate custom-agents tests from global agent dir ([`ed934f9c`](https://github.com/xynogen/pix-mono/commit/ed934f9c))

---

## 3 Jul 2026 · 10:47

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20260703-1047">release-20260703-1047</a></sub>

### Features

- **subagent** — Always run agents in background ([`aac6b8db`](https://github.com/xynogen/pix-mono/commit/aac6b8db))
- **subagent** — Add Mentor agent + footer stability + green tick ([`0cb402db`](https://github.com/xynogen/pix-mono/commit/0cb402db))

### Fixes

- **install** — Render ANSI bold escapes in section headers ([`6f926ba6`](https://github.com/xynogen/pix-mono/commit/6f926ba6))

---

## 3 Jul 2026 · 09:19

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20260703-0919">release-20260703-0919</a></sub>

### Fixes

- Pin remaining bare * deps + add dependency hygiene test ([`55115c70`](https://github.com/xynogen/pix-mono/commit/55115c70))
- Replace workspace:* and bare * deps with proper semver ranges ([`12a9010a`](https://github.com/xynogen/pix-mono/commit/12a9010a))

---

## 2 Jul 2026 · 15:26

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20260702-1526">release-20260702-1526</a></sub>

### Features

- **subagent** — Fix bugs, harden guardrails, improve test coverage ([`5472c307`](https://github.com/xynogen/pix-mono/commit/5472c307))

### Fixes

- **data** — Add subpath type mappings for collapse and pix-config ([`941edcdf`](https://github.com/xynogen/pix-mono/commit/941edcdf))
- **deps** — Use workspace:* for pix-data to resolve subpath exports in CI ([`5d45b5b6`](https://github.com/xynogen/pix-mono/commit/5d45b5b6))
- **prompts** — Add no-self-censorship directive to SOP ([`c6cfb8cb`](https://github.com/xynogen/pix-mono/commit/c6cfb8cb))
- **subagent** — Guard array index for strict TS noUncheckedIndexedAccess ([`5c69ee5b`](https://github.com/xynogen/pix-mono/commit/5c69ee5b))

---

## 2 Jul 2026 · 09:21

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20260702-0921">release-20260702-0921</a></sub>

### Features

- **data** — Unified pix.json config + auto-collapse for all tools ([`a9423493`](https://github.com/xynogen/pix-mono/commit/a9423493))
- **prompts** — Add writing voice rules to SOP ([`4ac141dd`](https://github.com/xynogen/pix-mono/commit/4ac141dd))

### Fixes

- **subagent** — Compact status line to icon + count ([`37b908c3`](https://github.com/xynogen/pix-mono/commit/37b908c3))

---

## 1 Jul 2026 · 15:57

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20260701-1557">release-20260701-1557</a></sub>

### Fixes

- **9router** — Validate output_file path before writing ([`0a76a5f4`](https://github.com/xynogen/pix-mono/commit/0a76a5f4))

---

## 1 Jul 2026 · 15:47

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20260701-1547">release-20260701-1547</a></sub>

### Features

- **9router** — Add output_file param to transcribe tool ([`2357c36e`](https://github.com/xynogen/pix-mono/commit/2357c36e))

---

## 1 Jul 2026 · 15:13

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20260701-1513">release-20260701-1513</a></sub>

### Features

- **skills** — Add human skill — AI writing humanizer ([`05adf590`](https://github.com/xynogen/pix-mono/commit/05adf590))

---

## 30 Jun 2026 · 17:11

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20260630-1711">release-20260630-1711</a></sub>

### Features

- **subagent** — Add agent icon to subagent status bar via pix-pretty catalog ([`fd8a54ea`](https://github.com/xynogen/pix-mono/commit/fd8a54ea))

---

## 30 Jun 2026 · 15:56

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20260630-1556">release-20260630-1556</a></sub>

### Fixes

- ***** — noUncheckedIndexedAccess — eliminate as-casts with at<T>, guards, and ?? fallbacks ([`6690369a`](https://github.com/xynogen/pix-mono/commit/6690369a))
- **subagent** — Use streaming-only duration for t/s and fix paren color in token display ([`b2c54d4f`](https://github.com/xynogen/pix-mono/commit/b2c54d4f))

---

## 30 Jun 2026 · 15:02

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20260630-1502">release-20260630-1502</a></sub>

### Fixes

- ***** — Replace noAssignInExpressions patterns and noBannedTypes violations ([`31add7e9`](https://github.com/xynogen/pix-mono/commit/31add7e9))

---

## 29 Jun 2026 · 17:46

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20260629-1746">release-20260629-1746</a></sub>

### Features

- **scripts** — Support per-package filtering in dev-link.sh ([`0f274fdc`](https://github.com/xynogen/pix-mono/commit/0f274fdc))

### Fixes

- **pretty** — Pin pix-pretty ^1.7.9 across consumers; feat(pix-skills): off-context skills by default ([`7d33fc19`](https://github.com/xynogen/pix-mono/commit/7d33fc19))

---

## 26 Jun 2026 · 22:50

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20260626-2250">release-20260626-2250</a></sub>

### Fixes

- **publish** — Fetch tags in Publish workflow so the release tag is discoverable ([`bf30d1f4`](https://github.com/xynogen/pix-mono/commit/bf30d1f4))
- **publish-all** — Dry-run output no longer claims packages were published ([`59e10340`](https://github.com/xynogen/pix-mono/commit/59e10340))

---

## 26 Jun 2026 · 22:39

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20260626-2239">release-20260626-2239</a></sub>

### Features

- **pretty** — Semantic icon catalog with nerd/unicode/ascii modes ([`102dd808`](https://github.com/xynogen/pix-mono/commit/102dd808))

---

## 26 Jun 2026 · 15:26

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20260626-1526">release-20260626-1526</a></sub>

### Features

- **optimizer** — Add unicode/ascii icon fallbacks + /optimizer toggle ([`e7caa479`](https://github.com/xynogen/pix-mono/commit/e7caa479))

### Fixes

- **prompts** — Host-aware dedup + rename AGENT.md to SOP.md ([`9915f129`](https://github.com/xynogen/pix-mono/commit/9915f129))

---

## 25 Jun 2026 · 21:18

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20260625-2118">release-20260625-2118</a></sub>

### Fixes

- **subagent** — Agent name color + turn glyph ([`903a5c8c`](https://github.com/xynogen/pix-mono/commit/903a5c8c))
- Correct stale doc-comments that contradict actual code behavior ([`d0c2a7df`](https://github.com/xynogen/pix-mono/commit/d0c2a7df))

---

## 25 Jun 2026 · 14:53

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20260625-1453">release-20260625-1453</a></sub>

### Fixes

- **subagent** — Decouple model from subagent_type — caller model always wins ([`4c8bef3f`](https://github.com/xynogen/pix-mono/commit/4c8bef3f))

---

## 25 Jun 2026 · 08:00

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20260625-0800">release-20260625-0800</a></sub>

### Features

- **data** — Add benchlm.ai fallback when modelgrep benchmarks are null ([`d83c4f3b`](https://github.com/xynogen/pix-mono/commit/d83c4f3b))

### Fixes

- **models** — Sink off-catalog models below benched-but-unscored in /models picker ([`e65e5f7e`](https://github.com/xynogen/pix-mono/commit/e65e5f7e))

---

## 24 Jun 2026 · 17:15

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20260624-1715">release-20260624-1715</a></sub>

### Fixes

- **data** — Drop dead benchmarked=1 filter that emptied the model catalog ([`7d166762`](https://github.com/xynogen/pix-mono/commit/7d166762))

---

## 24 Jun 2026 · 17:05

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20260624-1705">release-20260624-1705</a></sub>

### Features

- **display** — Wrap expanded pastes in <paste> boundaries ([`2f7d3ef3`](https://github.com/xynogen/pix-mono/commit/2f7d3ef3))

---

## 24 Jun 2026 · 08:18

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20260624-0818">release-20260624-0818</a></sub>

### Fixes

- **optimizer** — Persist tool state to disk across sessions ([`ecd41a08`](https://github.com/xynogen/pix-mono/commit/ecd41a08))

---

## 24 Jun 2026 · 04:29

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20260624-0429">release-20260624-0429</a></sub>

### Features

- **pretty** — Restore overlay auto-deny timer as dead-man's switch ([`73466700`](https://github.com/xynogen/pix-mono/commit/73466700))
- **sudo** — Auto-deny root prompt after 60s idle (dead-man's switch) ([`a9fcc8b3`](https://github.com/xynogen/pix-mono/commit/a9fcc8b3))

---

## 24 Jun 2026 · 04:00

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20260624-0400">release-20260624-0400</a></sub>

### Features

- **gate** — Merge path + command concerns into one dialog ([`101e9623`](https://github.com/xynogen/pix-mono/commit/101e9623))
- **skills** — Add auto-load environment skill ([`3d06ae4c`](https://github.com/xynogen/pix-mono/commit/3d06ae4c))
- **sudo** — Render pix-bash-style framed output ([`1519ef40`](https://github.com/xynogen/pix-mono/commit/1519ef40))

### Fixes

- **pretty** — Wrap long overlay title/body instead of truncating ([`836566c4`](https://github.com/xynogen/pix-mono/commit/836566c4))

---

## 23 Jun 2026 · 16:46

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20260623-1646">release-20260623-1646</a></sub>

### Fixes

- **models** — Color rank by bench score, matching ⚡score scale ([`a4fa9089`](https://github.com/xynogen/pix-mono/commit/a4fa9089))

---

## 23 Jun 2026 · 16:03

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20260623-1603">release-20260623-1603</a></sub>

### Fixes

- **skills** — Fix handoff skill detection — use bash tool with literal path, not shell command block ([`7764d0b0`](https://github.com/xynogen/pix-mono/commit/7764d0b0))

---

## 23 Jun 2026 · 15:43

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20260623-1543">release-20260623-1543</a></sub>

### Fixes

- **footer** — Color lightning bolt same as bench score, green cost string ([`69b54562`](https://github.com/xynogen/pix-mono/commit/69b54562))
- **gate** — Shorten block reason message for model clarity ([`dbe9dc1b`](https://github.com/xynogen/pix-mono/commit/dbe9dc1b))

---

## 23 Jun 2026 · 12:45

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20260623-1245">release-20260623-1245</a></sub>

### Features

- **gate** — Add path protection with tiered dialogs (block/warn/info), prompt-only bash gate ([`4c203112`](https://github.com/xynogen/pix-mono/commit/4c203112))

### Fixes

- **pretty** — Remove timeout from gate-overlay, dialog waits indefinitely ([`b463df10`](https://github.com/xynogen/pix-mono/commit/b463df10))

---

## 23 Jun 2026 · 11:00

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20260623-1100">release-20260623-1100</a></sub>

### Fixes

- **data** — Add benchScoreColor helper (score→color mapping) ([`65430fd1`](https://github.com/xynogen/pix-mono/commit/65430fd1))

---

## 23 Jun 2026 · 09:02

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20260623-0902">release-20260623-0902</a></sub>

### Fixes

- **ask** — Inline modal-frame to fix Node CJS subpath resolve ([`ac1cc8c7`](https://github.com/xynogen/pix-mono/commit/ac1cc8c7))

---

## 23 Jun 2026 · 01:54

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20260623-0154">release-20260623-0154</a></sub>

### Features

- **ask** — Floating modal, solid bg, radio/checkbox glyphs, remove chat sentinel ([`d8cf42f8`](https://github.com/xynogen/pix-mono/commit/d8cf42f8))

---

## 23 Jun 2026 · 01:47

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20260623-0147">release-20260623-0147</a></sub>

### Fixes

- **ask** — Floating modal overlay, solid bg, radio/checkbox glyphs, esc-back, no numbers ([`07da2ca0`](https://github.com/xynogen/pix-mono/commit/07da2ca0))

---

## 23 Jun 2026 · 01:02

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20260623-0102">release-20260623-0102</a></sub>

### Fixes

- **optimizer** — Stop auto-prefixing find with rtk ([`167be3fe`](https://github.com/xynogen/pix-mono/commit/167be3fe))

---

## 23 Jun 2026 · 00:29

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20260623-0029">release-20260623-0029</a></sub>

### Features

- **data** — Swap to modelgrep single source with calibrated coding score ([`4dfb4431`](https://github.com/xynogen/pix-mono/commit/4dfb4431))

---

## 22 Jun 2026 · 13:09

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20260622-1309">release-20260622-1309</a></sub>

### Fixes

- **subagent** — Unify on typebox v1 (drop @sinclair/typebox 0.34) ([`651d7b39`](https://github.com/xynogen/pix-mono/commit/651d7b39))
- **todo** — Cascade-close earlier items when opening a later one ([`5457c00d`](https://github.com/xynogen/pix-mono/commit/5457c00d))

---

## 22 Jun 2026 · 10:53

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20260622-1053">release-20260622-1053</a></sub>

### Fixes

- **pretty** — Hatch all filler rows in split diff, not just empty sides ([`3413b054`](https://github.com/xynogen/pix-mono/commit/3413b054))

---

## 22 Jun 2026 · 10:31

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20260622-1031">release-20260622-1031</a></sub>

### Features

- **pretty** — Add shared gate-overlay permission dialog ([`0c9337e7`](https://github.com/xynogen/pix-mono/commit/0c9337e7))
- **sudo** — Persist PAM ticket across calls, share gate-overlay dialog ([`14338c72`](https://github.com/xynogen/pix-mono/commit/14338c72))
- **update** — Add confirm + progress overlays to self-update flow ([`c1de1664`](https://github.com/xynogen/pix-mono/commit/c1de1664))

### Fixes

- **pretty** — Add confirm + progress overlay sources for exported paths ([`110bf0eb`](https://github.com/xynogen/pix-mono/commit/110bf0eb))
- **scripts** — Exclude pix-update from uninstall sweep ([`ffa4803f`](https://github.com/xynogen/pix-mono/commit/ffa4803f))

---

## 22 Jun 2026 · 08:42

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20260622-0842">release-20260622-0842</a></sub>

### Fixes

- **optimizer** — Drop curl/wget from RTK auto-wrap ([`dee9b194`](https://github.com/xynogen/pix-mono/commit/dee9b194))

---

## 22 Jun 2026 · 08:37

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20260622-0837">release-20260622-0837</a></sub>

### Fixes

- **core** — Register pix-data to warm benchlm/models.dev cache ([`fbcb60bc`](https://github.com/xynogen/pix-mono/commit/fbcb60bc))

---

## 22 Jun 2026 · 08:24

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20260622-0824">release-20260622-0824</a></sub>

### Fixes

- **display** — Strip cursor ANSI codes before marker matching, add to pix-core ([`8e0de1fa`](https://github.com/xynogen/pix-mono/commit/8e0de1fa))

---

## 21 Jun 2026 · 04:19

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20260621-0419">release-20260621-0419</a></sub>

### Features

- **display** — New package — paste chip rendering + thinking block display ([`2c35d048`](https://github.com/xynogen/pix-mono/commit/2c35d048))

---

## 21 Jun 2026 · 04:02

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20260621-0402">release-20260621-0402</a></sub>

### Features

- **subagent** — Show ctx%/t/s + one-line widget, fix spinner freeze ([`05a7bfab`](https://github.com/xynogen/pix-mono/commit/05a7bfab))
- **todo** — Bump 0.1.5 → 0.1.6 ([`5f7aa52a`](https://github.com/xynogen/pix-mono/commit/5f7aa52a))

---

## 21 Jun 2026 · 03:18

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20260621-0318">release-20260621-0318</a></sub>

### Fixes

- **subagent** — Drop running inline render, linger finished widget 5s then auto-drop ([`2ccb44ed`](https://github.com/xynogen/pix-mono/commit/2ccb44ed))
- **welcome** — Drop +N ext suffix from Tools line ([`25fef3b4`](https://github.com/xynogen/pix-mono/commit/25fef3b4))

---

## 21 Jun 2026 · 02:50

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20260621-0250">release-20260621-0250</a></sub>

### Fixes

- **subagent** — Tick finished-age on turn_start not tool_execution_start; default foreground in prompt ([`cc146c78`](https://github.com/xynogen/pix-mono/commit/cc146c78))

---

## 21 Jun 2026 · 02:40

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20260621-0240">release-20260621-0240</a></sub>

### Features

- **core** — Add pix-subagent as core member ([`38b6246c`](https://github.com/xynogen/pix-mono/commit/38b6246c))

### Fixes

- **footer** — Avoid stale ctx in setInterval git poller ([`58efeafb`](https://github.com/xynogen/pix-mono/commit/58efeafb))

---

## 21 Jun 2026 · 02:31

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20260621-0231">release-20260621-0231</a></sub>

### Features

- **subagent** — Extension entry wiring (3 tools, widget, lifecycle) ([`be8cebd1`](https://github.com/xynogen/pix-mono/commit/be8cebd1))
- **subagent** — Widget + notification with model shown inline ([`c799aea2`](https://github.com/xynogen/pix-mono/commit/c799aea2))
- **subagent** — The 3 tools (agent/agent_result/agent_steer) with always-on model label ([`24040e11`](https://github.com/xynogen/pix-mono/commit/24040e11))
- **subagent** — Port agent-manager (trim worktree) ([`87091bb3`](https://github.com/xynogen/pix-mono/commit/87091bb3))
- **subagent** — Port agent-runner (trim worktree/memory, add allowed_tools seam) ([`d5bc0234`](https://github.com/xynogen/pix-mono/commit/d5bc0234))
- **subagent** — Port prompts/invocation/model-resolver + test ([`9fa2a9a2`](https://github.com/xynogen/pix-mono/commit/9fa2a9a2))
- **subagent** — Port custom-agents loader + test ([`c26a14ee`](https://github.com/xynogen/pix-mono/commit/c26a14ee))
- **subagent** — Port agent registry + tests ([`85087654`](https://github.com/xynogen/pix-mono/commit/85087654))
- **subagent** — Port leaf modules (usage/env/context/types) ([`f18a562f`](https://github.com/xynogen/pix-mono/commit/f18a562f))

### Fixes

- Add @xynogen/pix-gate/lib path mapping for tsc ([`86429837`](https://github.com/xynogen/pix-mono/commit/86429837))

---

## 21 Jun 2026 · 00:24

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20260621-0024">release-20260621-0024</a></sub>

### Features

- **optimizer** — Add ponytail lazy-dev mode as 4th /opt tool ([`da2bd3ea`](https://github.com/xynogen/pix-mono/commit/da2bd3ea))

### Fixes

- **nudge** — Warn instead of block on bash tool nudges ([`d7994075`](https://github.com/xynogen/pix-mono/commit/d7994075))

---

## 20 Jun 2026 · 23:46

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20260620-2346">release-20260620-2346</a></sub>

### Features

- **skills** — Pre-populate commit Phase 1 with live git status/diff directives ([`db7a2a37`](https://github.com/xynogen/pix-mono/commit/db7a2a37))

---

## 20 Jun 2026 · 23:28

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20260620-2328">release-20260620-2328</a></sub>

### Features

- **commands** — Remove /diff command in favor of pix-skills diff skill ([`dcca3aa3`](https://github.com/xynogen/pix-mono/commit/dcca3aa3))
- **skills** — Add !`cmd` directive interpolation gated by pix-gate (auto-deny, no prompt) ([`5a43d29a`](https://github.com/xynogen/pix-mono/commit/5a43d29a))

---

## 20 Jun 2026 · 20:56

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20260620-2056">release-20260620-2056</a></sub>

### Features

- **prompts** — Route irreversible-action confirmation through ask_user ([`17580d99`](https://github.com/xynogen/pix-mono/commit/17580d99))

---

## 20 Jun 2026 · 20:54

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20260620-2054">release-20260620-2054</a></sub>

### Fixes

- **update** — Parallelize install-method probes and update steps ([`5683521f`](https://github.com/xynogen/pix-mono/commit/5683521f))

---

## 20 Jun 2026 · 16:50

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20260620-1650">release-20260620-1650</a></sub>

### Features

- **skills** — Add subagent parallel-delegate skill ([`38ba2b47`](https://github.com/xynogen/pix-mono/commit/38ba2b47))

### Fixes

- **once** — Per-instance WeakMap guard for standalone tool packages ([`c655c3b7`](https://github.com/xynogen/pix-mono/commit/c655c3b7))
- **once** — Per-instance dedup via WeakMap keyed on pi — fixes /new /resume /fork /reload rehydration ([`6c01924f`](https://github.com/xynogen/pix-mono/commit/6c01924f))

---

## 19 Jun 2026 · 21:29

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20260619-2129">release-20260619-2129</a></sub>

### Features

- **skills** — Make all skills model-invocable, refresh README table ([`2c228779`](https://github.com/xynogen/pix-mono/commit/2c228779))

---

## 19 Jun 2026 · 11:04

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20260619-1104">release-20260619-1104</a></sub>

### Fixes

- **welcome** — Show skills count from fs scan, not before_agent_start ([`ddb5147d`](https://github.com/xynogen/pix-mono/commit/ddb5147d))

---

## 19 Jun 2026 · 10:26

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20260619-1026">release-20260619-1026</a></sub>

### Fixes

- **optimizer** — Make jq/toon probe lazy — warn on first JSON-relevant prompt ([`9559282c`](https://github.com/xynogen/pix-mono/commit/9559282c))
- **optimizer** — Remove duplicate rtk warn from tool_call, session_start is enough ([`35f6efda`](https://github.com/xynogen/pix-mono/commit/35f6efda))
- **optimizer** — Notify rtk missing at session_start not lazily on tool_call ([`7de1d189`](https://github.com/xynogen/pix-mono/commit/7de1d189))
- **optimizer** — Probe jq+toon at session_start, notify once if missing ([`795c4ea9`](https://github.com/xynogen/pix-mono/commit/795c4ea9))

---

## 19 Jun 2026 · 10:10

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20260619-1010">release-20260619-1010</a></sub>

### Fixes

- **skills** — Register resources_discover handler so Pi loads bundled skills ([`7ba9bde5`](https://github.com/xynogen/pix-mono/commit/7ba9bde5))

---

## 19 Jun 2026 · 09:15

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20260619-0915">release-20260619-0915</a></sub>

### Features

- **skills** — Add notion retrieval skill ([`c5da5d93`](https://github.com/xynogen/pix-mono/commit/c5da5d93))

---

## 19 Jun 2026 · 00:57

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20260619-0057">release-20260619-0057</a></sub>

### Features

- **themes** — Add 5 dark themes ([`eb8e75f0`](https://github.com/xynogen/pix-mono/commit/eb8e75f0))

---

## 18 Jun 2026 · 21:11

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20260618-2111">release-20260618-2111</a></sub>

### Fixes

- **tools** — Guard tool registration with once() to dedupe core+standalone installs ([`1a3c48ff`](https://github.com/xynogen/pix-mono/commit/1a3c48ff))
- **update** — Update pix extensions via canonical install.sh ([`b81af256`](https://github.com/xynogen/pix-mono/commit/b81af256))

---

## 18 Jun 2026 · 20:20

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20260618-2020">release-20260618-2020</a></sub>

### Features

- **core** — Bundle tool suite + optimizer + gate into core ([`071eee9a`](https://github.com/xynogen/pix-mono/commit/071eee9a))

---

## 18 Jun 2026 · 17:41

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20260618-1741">release-20260618-1741</a></sub>

### Features

- **core** — Activate members as real meta-package with dedupe guard ([`d511d2f3`](https://github.com/xynogen/pix-mono/commit/d511d2f3))

---

## 18 Jun 2026 · 17:07

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20260618-1707">release-20260618-1707</a></sub>

### Features

- **gate** — New package — permission gate for dangerous bash commands ([`e2b94019`](https://github.com/xynogen/pix-mono/commit/e2b94019))

### Fixes

- **docs** — Fix remaining stale content found by audit agent ([`28c5c324`](https://github.com/xynogen/pix-mono/commit/28c5c324))
- **docs** — Update stale READMEs for pix-core, pix-pretty, pix-skills ([`745f3b52`](https://github.com/xynogen/pix-mono/commit/745f3b52))
- **docs** — Remove stale 'Also included in pix-core' notes from non-core packages ([`27a4127b`](https://github.com/xynogen/pix-mono/commit/27a4127b))
- **install** — Explicitly list pix-core sub-packages ([`3fc02c17`](https://github.com/xynogen/pix-mono/commit/3fc02c17))
- **publish-all** — Replace login retry with clear automation token instructions on EOTP ([`1b215cf7`](https://github.com/xynogen/pix-mono/commit/1b215cf7))
- **publish-all** — Auto npm login on EOTP/401, retry publish after re-auth ([`9d66e459`](https://github.com/xynogen/pix-mono/commit/9d66e459))
- Decode Buffer stderr/stdout in publish-all, show dry-run output ([`f3761734`](https://github.com/xynogen/pix-mono/commit/f3761734))

---

## 18 Jun 2026 · 11:59

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20260618-1159">release-20260618-1159</a></sub>

### Features

- **ask** — Extract ask tool into standalone package ([`50e97c2d`](https://github.com/xynogen/pix-mono/commit/50e97c2d))
- **bash** — Extract bash tool into standalone package ([`a4581663`](https://github.com/xynogen/pix-mono/commit/a4581663))
- **commands** — Upgrade /diff to TL;DR + per-file what/why/counts + impact ([`6dc65d68`](https://github.com/xynogen/pix-mono/commit/6dc65d68))
- **core** — Extract monolith into focused sub-packages ([`26bc07b5`](https://github.com/xynogen/pix-mono/commit/26bc07b5))
- **dev-link.sh** — Auto-register pi.extensions packages in settings.json on link/unlink ([`f8dca747`](https://github.com/xynogen/pix-mono/commit/f8dca747))
- **edit** — Extract edit tool into standalone package ([`0fc4047f`](https://github.com/xynogen/pix-mono/commit/0fc4047f))
- **find** — Extract find tool into standalone package ([`8b970c36`](https://github.com/xynogen/pix-mono/commit/8b970c36))
- **grep** — Extract grep tool into standalone package ([`1f3d4011`](https://github.com/xynogen/pix-mono/commit/1f3d4011))
- **ls** — Extract ls tool into standalone package ([`a35ab802`](https://github.com/xynogen/pix-mono/commit/a35ab802))
- **read** — Extract read tool into standalone package ([`c58b0147`](https://github.com/xynogen/pix-mono/commit/c58b0147))
- **skills** — Add graphify Step 7 — hyperedge hull visibility toggle ([`06c10876`](https://github.com/xynogen/pix-mono/commit/06c10876))
- **sudo** — Inline impl from pix-sudo-run, drop wrapper package ([`a3e9b097`](https://github.com/xynogen/pix-mono/commit/a3e9b097))
- **sudo** — Add sudo_run tool with interactive PAM password overlay ([`ac41be8f`](https://github.com/xynogen/pix-mono/commit/ac41be8f))
- **todo** — Extract todo tool into standalone package ([`a9937a72`](https://github.com/xynogen/pix-mono/commit/a9937a72))
- **toolbox** — Extract toolbox tool into standalone package ([`6cea0f14`](https://github.com/xynogen/pix-mono/commit/6cea0f14))
- **write** — Extract write tool into standalone package ([`aed90e67`](https://github.com/xynogen/pix-mono/commit/aed90e67))
- Extract sudo_run tool into standalone package ([`ee943c28`](https://github.com/xynogen/pix-mono/commit/ee943c28))

### Fixes

- **ask** — Remove dead renderLayout Container path, keep render() as sole TUI path ([`97294463`](https://github.com/xynogen/pix-mono/commit/97294463))
- **ask** — Remove dead single-select-layout duplicates ([`5030e95a`](https://github.com/xynogen/pix-mono/commit/5030e95a))
- **bash/read/write/edit/find/grep/ls** — Remove pi.extensions — lib packages, not standalone extensions ([`4718414c`](https://github.com/xynogen/pix-mono/commit/4718414c))
- **install** — Remove sub-packages from PIX_PACKAGES, load via pix-core dep graph ([`f10090c4`](https://github.com/xynogen/pix-mono/commit/f10090c4))
- **publish-all** — Treat EPUBLISHCONFLICT as skip, not failure ([`dc0e7d17`](https://github.com/xynogen/pix-mono/commit/dc0e7d17))
- **welcome** — Replace .ai/ gitignore rule with .pi/, keep graphify-out/ ([`1c78e144`](https://github.com/xynogen/pix-mono/commit/1c78e144))
- Remove pi.extensions from shim package to prevent duplicate tool registration ([`c5619224`](https://github.com/xynogen/pix-mono/commit/c5619224))

---

## 15 Jun 2026 · 17:21

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20260615-1721">release-20260615-1721</a></sub>

### Features

- **core** — Show thinking level in footer when off ([`1d0fc61f`](https://github.com/xynogen/pix-mono/commit/1d0fc61f))

---

## 15 Jun 2026 · 15:28

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20260615-1528">release-20260615-1528</a></sub>

### Features

- **skills** — Harden agent directives with mechanical triggers ([`66fb9e76`](https://github.com/xynogen/pix-mono/commit/66fb9e76))

---

## 15 Jun 2026 · 15:23

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20260615-1523">release-20260615-1523</a></sub>

### Fixes

- **pretty** — Add trailing space after text paste chips ([`8d608c37`](https://github.com/xynogen/pix-mono/commit/8d608c37))

---

## 15 Jun 2026 · 14:08

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20260615-1408">release-20260615-1408</a></sub>

### Features

- **pretty** — Restyle paste chips with icons, compact numbers, and auto-space ([`d2fe5723`](https://github.com/xynogen/pix-mono/commit/d2fe5723))

### Fixes

- **core** — Inject capability nudge as system prompt ([`8fa06acb`](https://github.com/xynogen/pix-mono/commit/8fa06acb))

---

## 14 Jun 2026 · 13:27

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20260614-1327">release-20260614-1327</a></sub>

### Fixes

- **core** — Remove /toolbox from nudge, fire reminder every 10 turns ([`7629c842`](https://github.com/xynogen/pix-mono/commit/7629c842))
- **core** — Robust slash-commands.js resolution + live model in welcome ([`e37eee41`](https://github.com/xynogen/pix-mono/commit/e37eee41))

---

## 14 Jun 2026 · 12:10

<sub><a href="https://github.com/xynogen/pix-mono/releases/tag/release-20260614-1210">release-20260614-1210</a></sub>

### Fixes

- **core** — Remove duplicate read_skills registration ([`a19fb930`](https://github.com/xynogen/pix-mono/commit/a19fb930))

---

## release-0.2.0

### Features

- **core** — Simplify diff command set ([`769c14ba`](https://github.com/xynogen/pix-mono/commit/769c14ba))

---

## release-2026-06-12

### Features

- **9router** — Render fetch/search output dimmed ([`402f8d79`](https://github.com/xynogen/pix-mono/commit/402f8d79))
- **ask** — Add left/right arrow navigation between questions ([`0e21f0e1`](https://github.com/xynogen/pix-mono/commit/0e21f0e1))
- **core** — Self-heal removal of built-in /model command ([`75b4e7d7`](https://github.com/xynogen/pix-mono/commit/75b4e7d7))
- **core** — Color-coded todo render with highlighted active task ([`3556dd42`](https://github.com/xynogen/pix-mono/commit/3556dd42))
- **core** — Inject AGENT.md into system prompt via before_agent_start ([`aa5b8a2d`](https://github.com/xynogen/pix-mono/commit/aa5b8a2d))
- **nudge** — Frame orientation block as non-actionable ([`78662e93`](https://github.com/xynogen/pix-mono/commit/78662e93))
- **nudge** — Add graphify hint to orientation and per-turn reminder ([`906db2d2`](https://github.com/xynogen/pix-mono/commit/906db2d2))
- **pretty** — Dim line-capped previews for search tools with grep keyword highlight ([`37ff3d49`](https://github.com/xynogen/pix-mono/commit/37ff3d49))
- **pretty** — Render leaked reasoning blocks live during streaming ([`f8c45dfd`](https://github.com/xynogen/pix-mono/commit/f8c45dfd))
- **pretty/edit** — Show full split diff on edit tool result ([`26cb1da8`](https://github.com/xynogen/pix-mono/commit/26cb1da8))
- **scripts** — Add self-contained pix-mono installer ([`fb4f3dd6`](https://github.com/xynogen/pix-mono/commit/fb4f3dd6))
- **skills** — Add graphify skill ([`3bf3134a`](https://github.com/xynogen/pix-mono/commit/3bf3134a))
- **skills** — Also discover skills from ~/.pi/agent/skills ([`593f6bd2`](https://github.com/xynogen/pix-mono/commit/593f6bd2))
- **skills** — Add package with read_skill tool and skills bundle ([`58793a02`](https://github.com/xynogen/pix-mono/commit/58793a02))
- Pix monorepo — 6 Pi extension packages under bun workspaces ([`b31a597a`](https://github.com/xynogen/pix-mono/commit/b31a597a))

### Fixes

- **9router** — Reduce default preview cap from 40 to 32 lines ([`3abe104f`](https://github.com/xynogen/pix-mono/commit/3abe104f))
- **9router** — Format search/fetch tool output as clean markdown ([`551c4ec5`](https://github.com/xynogen/pix-mono/commit/551c4ec5))
- **core** — Restore ask.ts fields removed by biome unsafe autofix ([`eaeab047`](https://github.com/xynogen/pix-mono/commit/eaeab047))
- **nudge** — Replace fake toolbox() with skill() + /toolbox slash cmd ([`b3170616`](https://github.com/xynogen/pix-mono/commit/b3170616))
- **pretty** — Organize imports in ls.ts to satisfy CI gate ([`112c247d`](https://github.com/xynogen/pix-mono/commit/112c247d))
- **pretty** — Highlight grep matches in green instead of yellow ([`7ced491f`](https://github.com/xynogen/pix-mono/commit/7ced491f))
- **pretty** — Unify termW source and bake tool framing at full width ([`47eb9be4`](https://github.com/xynogen/pix-mono/commit/47eb9be4))
- **pretty** — Clamp bash tool render on small screens ([`0ee74580`](https://github.com/xynogen/pix-mono/commit/0ee74580))
- **pretty** — Compact multiline bash output preview ([`00342601`](https://github.com/xynogen/pix-mono/commit/00342601))
- **pretty** — Resolve terminal width via tty ioctl fallback ([`4bdeeb0e`](https://github.com/xynogen/pix-mono/commit/4bdeeb0e))
- **pretty** — Re-render diffs on terminal resize ([`3f9178ec`](https://github.com/xynogen/pix-mono/commit/3f9178ec))
- **pretty/diff-render** — Gap-free gutter via bg-continuous segments ([`a2f8b497`](https://github.com/xynogen/pix-mono/commit/a2f8b497))
- **skills** — Compact colored read_skills render and correct list parsing ([`fb8738c2`](https://github.com/xynogen/pix-mono/commit/fb8738c2))
