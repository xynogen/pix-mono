import { type Provider, providerRegistry } from "./registry.ts";

export type SearchType = "web" | "news";

export interface SearchRequest {
	query: string;
	searchType: SearchType;
	maxResults: number;
	/** 9router only: overrides the configured model for this request. */
	model?: string;
	signal?: AbortSignal;
}

export interface SearchResultItem {
	title: string;
	url: string;
	snippet: string;
	publishedAt?: string;
}

export interface SearchProvider extends Provider {
	search: (request: SearchRequest) => Promise<SearchResultItem[]>;
}

export const searchProviders = providerRegistry<SearchProvider>(
	"search",
	Symbol.for("@xynogen/pix-web/search-providers"),
);

export const registerSearchProvider = searchProviders.register;
export const getSearchProvider = searchProviders.get;
export const listSearchProviders = searchProviders.list;
export const listAllSearchProviders = searchProviders.listAll;
