import { type Provider, providerRegistry } from "./registry.ts";

export type FetchFormat = "markdown" | "text" | "html";

export interface FetchRequest {
	url: string;
	format: FetchFormat;
	maxCharacters: number;
	/** 9router only: overrides the configured model for this request. */
	model?: string;
	signal?: AbortSignal;
}

export interface FetchResponse {
	title?: string;
	url: string;
	content: string;
}

export interface FetchProvider extends Provider {
	fetch: (request: FetchRequest) => Promise<FetchResponse>;
}

export const fetchProviders = providerRegistry<FetchProvider>(
	"fetch",
	Symbol.for("@xynogen/pix-web/providers"),
);

export const registerFetchProvider = fetchProviders.register;
export const getFetchProvider = fetchProviders.get;
export const listFetchProviders = fetchProviders.list;
export const listAllFetchProviders = fetchProviders.listAll;
