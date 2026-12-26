/**
 * `details.error` codes that are not failures. Every other code is one, so a new
 * code is flagged by default; add it here only if it is feedback or a cancel.
 */
const NON_ERROR_CODES = new Set([
	"auth_required", // the user must authenticate, then retry
	"url_elicitation_required", // browser step to finish, or declined/cancelled by the user
	"not_connected", // the model must connect the server first
	"aborted", // cancelled by the caller
]);

/**
 * Decide the `isError` override for a finished tool result in the `tool_result` hook.
 *
 * Flag execution failures and unresolved tool calls so the call title matches the error result.
 * Returning only `isError` preserves the original content and details.
 * Auth and other precondition feedback remain unchanged.
 */
export function toolErrorOverride(details: unknown): { isError: true } | undefined {
	if (details && typeof details === "object" && "error" in details) {
		const code = (details as { error?: unknown }).error;
		if (typeof code === "string" && code !== "" && !NON_ERROR_CODES.has(code)) {
			return { isError: true };
		}
	}
	return undefined;
}
