import { type FetchRequest, type FetchResponse, fetchProviders } from "./providers.ts";
import type { AttemptError } from "./registry.ts";

export type ProviderAttemptError = AttemptError;

export interface ProviderResult {
	provider: string;
	data: FetchResponse;
	errors: ProviderAttemptError[];
}

export function runFetch(request: FetchRequest, providers?: string[]): Promise<ProviderResult> {
	return fetchProviders.run("curl", providers, request.signal, (provider) =>
		provider.fetch(request),
	);
}
