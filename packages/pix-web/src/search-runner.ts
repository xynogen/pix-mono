import type { AttemptError } from "./registry.ts";
import { type SearchRequest, type SearchResultItem, searchProviders } from "./search-providers.ts";

export type SearchAttemptError = AttemptError;

export interface SearchProviderResult {
	provider: string;
	data: SearchResultItem[];
	errors: SearchAttemptError[];
}

export function runSearch(
	request: SearchRequest,
	providers?: string[],
): Promise<SearchProviderResult> {
	return searchProviders.run("searxng", providers, request.signal, (provider) =>
		provider.search(request),
	);
}
