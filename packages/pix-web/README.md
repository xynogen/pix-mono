<p align="center">
  <img src="https://raw.githubusercontent.com/xynogen/pix-mono/main/.github/assets/pix-logo.svg" alt="Pix" width="152" height="80">
</p>

# pix-web

Provider-neutral `web` tool for Pi with two actions, `search` and `fetch`. It
returns plain text for model input. The bundled `pix-web` skill
(`read_skills(name="pix-web", full=true)`) shows the search-then-fetch pattern.

Built-in providers:

- Exa through `EXA_API_KEY`
- Tavily through `TAVILY_API_KEY`
- Firecrawl through `FIRECRAWL_API_KEY`
- Jina Reader through `JINA_API_KEY` (key is optional)
- Ollama through `OLLAMA_API_KEY` and `OLLAMA_URL`
- You.com through `YDC_API_KEY`
- 9Router through `NINEROUTER_URL` and `NINEROUTER_KEY`
- `curl`, a basic HTTP provider

The model fetches a page with these fields:

```ts
web({
  action: "fetch",
  url: string,
  format?: "markdown" | "text" | "html",
  max_characters?: number,
  model?: string, // 9Router only, this call only
});
```

The user picks the provider and default model. Use `/pix web` (the Web tab in `/pix`) to set the default
fetch provider and the 9Router fetch model. A call can pass `model` to use another 9Router model once;
it then runs on 9Router without fallback, and fails if another provider is selected. When no API provider is configured,
automatic selection uses Jina Reader, which works without a key. Select `curl` in `/pix web` to fetch directly. Other packages can register providers through
`@xynogen/pix-web/providers`.

`/pix web` sets the fetch and search defaults in one settings view.
The settings live in `~/.pi/agent/pix.json` under `fetch`. This example shows the section value:

```json
{
  "provider": "9router",
  "nineRouterModel": "exa"
}
```

Set the 9Router URL and API key in the shell environment:

```bash
export NINEROUTER_URL="https://your-router-host/v1"  # required; there is no default
export NINEROUTER_KEY="your-api-key"
```

Replace the example URL and key with the values for your 9Router server.
`ROUTER_API_BASE` and `ROUTER_API_KEY` also work as fallbacks.

A long `web` result shows a preview whose last rows fade out,
followed by `… N more lines (ctrl+o to expand)`. Expand to see the full page.

```ts
import { registerFetchProvider } from "@xynogen/pix-web/providers";

registerFetchProvider({
  id: "example",
  isConfigured: () => Boolean(process.env.EXAMPLE_API_KEY),
  fetch: async ({ url }) => ({
    url,
    content: "Example page text",
  }),
});
```

The public adapter contract uses normalized responses:

```ts
interface FetchProvider {
  id: string;
  isConfigured?: () => boolean;
  fetch: (request: FetchRequest) => Promise<FetchResponse>;
}
```

## Web search

The `web` tool's `search` action is provider-neutral too. It returns web or
news results as plain text.

Built-in search providers:

- SearXNG through `SEARXNG_URL` (no API key)
- Exa through `EXA_API_KEY`
- Tavily through `TAVILY_API_KEY`
- Perplexity through `PERPLEXITY_API_KEY`
- Serper through `SERPER_API_KEY`
- Brave Search through `BRAVE_API_KEY`
- You.com through `YDC_API_KEY`
- Google PSE through `GOOGLE_PSE_API_KEY` and `GOOGLE_PSE_CX`
- SearchAPI through `SEARCHAPI_API_KEY`
- Linkup through `LINKUP_API_KEY`
- Xquik (X posts) through `XQUIK_API_KEY`
- Ollama Search through `OLLAMA_API_KEY`
- GLM (z.ai Coding plan) through `ZAI_API_KEY`
- 9Router through `NINEROUTER_URL` and `NINEROUTER_KEY`

The model searches with these fields:

```ts
web({
  action: "search",
  query: string,
  search_type?: "web" | "news",
  max_results?: number,
  model?: string, // 9Router only, this call only
});
```

The user picks the provider and default model. Use `/pix web` to set the default
search provider and the 9Router search model; `model` overrides it for one call, as for fetch. The 9Router provider handles its
own fallback. When no API provider is configured, automatic selection uses
SearXNG.

Search settings live in `~/.pi/agent/pix.json` under `search`. This example shows the section value:

```json
{
  "provider": "exa",
  "nineRouterModel": "exa"
}
```

Other packages can register search providers through
`@xynogen/pix-web/search-providers`.

## Install

```bash
pi install npm:@xynogen/pix-web
```

> Standalone and opt-in. [`@xynogen/pix-core`](https://www.npmjs.com/package/@xynogen/pix-core) does not bundle it. Most providers need an API key.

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
