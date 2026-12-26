import { describe, expect, it } from "bun:test";
import { toolErrorOverride } from "../src/error-signal.ts";

describe("toolErrorOverride", () => {
	it("flags tool-execution failures (tool_error, call_failed)", () => {
		expect(toolErrorOverride({ error: "tool_error", server: "x" })).toEqual({ isError: true });
		expect(toolErrorOverride({ mode: "call", error: "call_failed", message: "boom" })).toEqual({
			isError: true,
		});
		expect(toolErrorOverride({ mode: "call", error: "tool_not_found" })).toEqual({ isError: true });
	});

	it("flags every real failure code", () => {
		for (const code of [
			"tool_not_found_after_reconnect",
			"connect_failed",
			"server_backoff",
			"server_not_found",
			"server_not_connected",
			"server_unavailable",
			"init_failed",
			"not_initialized",
			"not_found",
			"native_tool",
			"oauth_not_supported",
			"auth_start_failed",
			"auth_complete_failed",
			"not_authenticated",
			"missing_server",
			"missing_input",
			"empty_query",
			"query_too_long",
			"invalid_pattern",
			"unsafe_pattern",
		]) {
			expect(toolErrorOverride({ error: code }), code).toEqual({ isError: true });
		}
	});

	it("flags an unknown code by default", () => {
		expect(toolErrorOverride({ error: "some_new_code" })).toEqual({ isError: true });
	});

	it("leaves next-step feedback and cancellation unmarked", () => {
		for (const code of ["auth_required", "url_elicitation_required", "not_connected", "aborted"]) {
			expect(toolErrorOverride({ error: code }), code).toBeUndefined();
		}
		expect(toolErrorOverride({ ok: true })).toBeUndefined(); // no error breadcrumb at all
	});

	it("returns only { isError: true } so pi's field-by-field merge keeps content and details", () => {
		expect(Object.keys(toolErrorOverride({ error: "tool_error" }) ?? {})).toEqual(["isError"]);
	});

	it("ignores malformed details (nullish, non-object, non-string error)", () => {
		expect(toolErrorOverride(undefined)).toBeUndefined();
		expect(toolErrorOverride("tool_error")).toBeUndefined();
		expect(toolErrorOverride({ error: 123 })).toBeUndefined();
		expect(toolErrorOverride({ error: "" })).toBeUndefined();
		expect(toolErrorOverride({ error: undefined })).toBeUndefined();
	});
});
