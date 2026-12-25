/** Provider registry and ordered fallback runner shared by fetch and search. */

import { getErrorMessage } from "@xynogen/pix-runtime/errors";

export interface Provider {
	id: string;
	isConfigured?: () => boolean;
	/** Env var names this provider reads, shown in the /web settings view. */
	env?: string[];
}

export interface ProviderStatus {
	id: string;
	configured: boolean;
	env: string[];
}

export interface AttemptError {
	provider: string;
	message: string;
}

const isConfigured = (provider: Provider): boolean => provider.isConfigured?.() ?? true;

export function providerRegistry<P extends Provider>(kind: "fetch" | "search", key: symbol) {
	// On globalThis: a Pi reload re-evaluates modules and must not drop registrations.
	const providers = (): Map<string, P> => {
		const root = globalThis as typeof globalThis & { [key: symbol]: Map<string, P> | undefined };
		let map = root[key];
		if (!map) {
			map = new Map();
			root[key] = map;
		}
		return map;
	};
	const list = (): P[] => [...providers().values()].filter(isConfigured);
	const candidates = (localId: string, requested?: string[]): P[] => {
		if (!requested?.length) {
			const available = list();
			const remote = available.filter((provider) => provider.id !== localId);
			return remote.length > 0 ? remote : available;
		}
		return requested.map((id) => {
			const provider = providers().get(id);
			if (!provider) throw new Error(`Unknown ${kind} provider '${id}'`);
			return provider;
		});
	};

	return {
		register(provider: P): void {
			if (!provider.id.trim()) throw new Error(`A ${kind} provider needs an id`);
			providers().set(provider.id, provider);
		},
		get: (id: string): P | undefined => providers().get(id),
		list,
		/** Every provider with its configured state and env var names — for the settings picker. */
		listAll: (): ProviderStatus[] =>
			[...providers().values()].map((provider) => ({
				id: provider.id,
				configured: isConfigured(provider),
				env: provider.env ?? [],
			})),
		/**
		 * Try providers in order until one succeeds. Without `requested`, `localId`
		 * (the keyless fallback) runs only when no other provider is configured.
		 */
		async run<T>(
			localId: string,
			requested: string[] | undefined,
			signal: AbortSignal | undefined,
			call: (provider: P) => Promise<T>,
		): Promise<{ provider: string; data: T; errors: AttemptError[] }> {
			const available = candidates(localId, requested).filter(isConfigured);
			if (available.length === 0) throw new Error(`No configured ${kind} provider`);

			const errors: AttemptError[] = [];
			for (const provider of available) {
				signal?.throwIfAborted();
				try {
					return { provider: provider.id, data: await call(provider), errors };
				} catch (error) {
					signal?.throwIfAborted();
					if (error instanceof DOMException && error.name === "AbortError") throw error;
					errors.push({ provider: provider.id, message: getErrorMessage(error) });
				}
			}

			throw new Error(
				`${kind} failed through ${errors.map((error) => error.provider).join(", ")}: ${errors
					.map((error) => error.message)
					.join(" | ")}`,
			);
		},
	};
}
