/**
 * Tools that stay in the prompt: pix-core does not defer them, and the pix-toolbox
 * picker shows them as read-only.
 */
export const ALWAYS_ON_TOOLS: ReadonlySet<string> = new Set([
	"read",
	"bash",
	"edit",
	"write",
	"tool_search",
	"codemode",
	// Skills hide their descriptions from the prompt; a deferred loader left them unreachable.
	"read_skills",
]);
