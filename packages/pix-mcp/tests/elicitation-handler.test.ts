import { beforeEach, describe, expect, it, mock } from "bun:test";
import type { ElicitRequest } from "@modelcontextprotocol/client";

const mocks = {
	open: mock(async () => undefined as any),
};

mock.module("open", () => ({ default: mocks.open }));

function request(params: ElicitRequest["params"]): ElicitRequest {
	return { method: "elicitation/create", params } as ElicitRequest;
}

describe("MCP elicitation", () => {
	beforeEach(() => {
		mocks.open.mockReset();
		mocks.open.mockImplementation(async () => undefined as any);
	});

	it("collects a form with stock Pi dialogs and lets the user review it before sending", async () => {
		const { handleElicitationRequest } = await import("../src/elicitation-handler.ts");
		const ui = {
			select: mock()
				.mockResolvedValueOnce("Continue")
				.mockResolvedValueOnce("Enter value")
				.mockResolvedValueOnce("Submit"),
			input: mock().mockResolvedValueOnce("octocat"),
			notify: mock(() => {}),
		};

		const result = await handleElicitationRequest(
			{ serverName: "github", ui: ui as any, allowUrl: true },
			request({
				mode: "form",
				message: "Please provide your GitHub username",
				requestedSchema: {
					type: "object",
					properties: {
						username: { type: "string", title: "GitHub username", minLength: 1 },
					},
					required: ["username"],
				},
			}),
		);

		expect(ui.select.mock.calls[0]).toEqual([
			"MCP Input Request\nServer: github\n\nPlease provide your GitHub username",
			["Continue", "Decline"],
			{ signal: undefined },
		]);
		expect(ui.input).toHaveBeenCalledWith(
			"MCP server github: GitHub username (required)",
			undefined,
			{
				signal: undefined,
			},
		);
		expect(ui.select.mock.calls[2]?.[0]).toContain("GitHub username: octocat");
		expect(result).toEqual({ action: "accept", content: { username: "octocat" } });
	});

	it("lets the user edit a value from the review screen", async () => {
		const { handleElicitationRequest } = await import("../src/elicitation-handler.ts");
		const ui = {
			select: mock()
				.mockResolvedValueOnce("Continue")
				.mockResolvedValueOnce("Enter value")
				.mockResolvedValueOnce("Edit")
				.mockResolvedValueOnce("Name (name)")
				.mockResolvedValueOnce("Enter value")
				.mockResolvedValueOnce("Submit"),
			input: mock().mockResolvedValueOnce("Old").mockResolvedValueOnce("New"),
			notify: mock(() => {}),
		};

		const result = await handleElicitationRequest(
			{ serverName: "demo", ui: ui as any, allowUrl: true },
			request({
				mode: "form",
				message: "Choose a name",
				requestedSchema: {
					type: "object",
					properties: { name: { type: "string", title: "Name" } },
				},
			}),
		);

		expect(ui.input.mock.calls[1]).toEqual(["MCP server demo: Name", "Old", { signal: undefined }]);
		expect(result).toEqual({ action: "accept", content: { name: "New" } });
	});

	it("validates form values and lets the user correct invalid input", async () => {
		const { handleElicitationRequest } = await import("../src/elicitation-handler.ts");
		const ui = {
			select: mock()
				.mockResolvedValueOnce("Continue")
				.mockResolvedValueOnce("Enter value")
				.mockResolvedValueOnce("Enter value")
				.mockResolvedValueOnce("Submit"),
			input: mock()
				.mockResolvedValueOnce("not-an-email")
				.mockResolvedValueOnce("octocat@example.com"),
			notify: mock(() => {}),
		};

		const result = await handleElicitationRequest(
			{ serverName: "demo", ui: ui as any, allowUrl: true },
			request({
				mode: "form",
				message: "Contact details",
				requestedSchema: {
					type: "object",
					properties: {
						email: { type: "string", format: "email" },
					},
					required: ["email"],
				},
			}),
		);

		expect(ui.notify).toHaveBeenCalledWith(expect.stringContaining("email"), "error");
		expect(result).toEqual({ action: "accept", content: { email: "octocat@example.com" } });
	});

	it.each([
		["number", false],
		["number", true],
		["integer", false],
		["integer", true],
	] as const)("rejects blank %s input and reprompts when required=%s", async (type, required) => {
		const { handleElicitationRequest } = await import("../src/elicitation-handler.ts");
		const ui = {
			select: mock()
				.mockResolvedValueOnce("Continue")
				.mockResolvedValueOnce("Enter value")
				.mockResolvedValueOnce("Enter value")
				.mockResolvedValueOnce("Submit"),
			input: mock().mockResolvedValueOnce("   ").mockResolvedValueOnce("7"),
			notify: mock(() => {}),
		};

		const result = await handleElicitationRequest(
			{ serverName: "demo", ui: ui as any, allowUrl: false },
			request({
				mode: "form",
				message: "Choose a quantity",
				requestedSchema: {
					type: "object",
					properties: { quantity: { type } },
					...(required ? { required: ["quantity"] } : {}),
				},
			}),
		);

		expect(ui.notify).toHaveBeenCalledWith("Elicitation field quantity must be a number", "error");
		expect(ui.input).toHaveBeenCalledTimes(2);
		expect(result).toEqual({ action: "accept", content: { quantity: 7 } });
	});

	it("maps explicit refusal and dialog dismissal to decline and cancel", async () => {
		const { handleElicitationRequest } = await import("../src/elicitation-handler.ts");
		const params = request({
			mode: "form",
			message: "Provide a value",
			requestedSchema: { type: "object", properties: {} },
		});

		await expect(
			handleElicitationRequest(
				{
					serverName: "demo",
					ui: { select: mock().mockResolvedValue("Decline") } as any,
					allowUrl: true,
				},
				params,
			),
		).resolves.toEqual({ action: "decline" });
		await expect(
			handleElicitationRequest(
				{
					serverName: "demo",
					ui: { select: mock().mockResolvedValue(undefined) } as any,
					allowUrl: true,
				},
				params,
			),
		).resolves.toEqual({ action: "cancel" });
	});

	it("does not open URL elicitations that are declined or dismissed", async () => {
		const { handleElicitationRequest } = await import("../src/elicitation-handler.ts");
		const params = request({
			mode: "url",
			message: "Authorize",
			elicitationId: "auth-1",
			url: "https://example.com/authorize",
		});

		await expect(
			handleElicitationRequest(
				{
					serverName: "demo",
					ui: { select: mock().mockResolvedValue("Decline") } as any,
					allowUrl: true,
				},
				params,
			),
		).resolves.toEqual({ action: "decline" });
		await expect(
			handleElicitationRequest(
				{
					serverName: "demo",
					ui: { select: mock().mockResolvedValue(undefined) } as any,
					allowUrl: true,
				},
				params,
			),
		).resolves.toEqual({ action: "cancel" });
		expect(mocks.open).not.toHaveBeenCalled();
	});

	it("shows the server, host, and full URL before opening an accepted URL elicitation", async () => {
		const { handleElicitationRequest } = await import("../src/elicitation-handler.ts");
		const onUrlAccepted = mock(() => {});
		const ui = {
			select: mock().mockResolvedValueOnce("Open"),
			input: mock(() => {}),
			notify: mock(() => {}),
		};
		const url = "https://checkout.example.com/authorize?state=a%2Fb";

		const result = await handleElicitationRequest(
			{ serverName: "payments", ui: ui as any, allowUrl: true, onUrlAccepted },
			request({
				mode: "url",
				message: "Authorize the payment provider",
				elicitationId: "payment-1",
				url,
			}),
		);

		expect(ui.select).toHaveBeenCalledWith(
			[
				"MCP Browser Request",
				"Server: payments",
				"",
				"Authorize the payment provider",
				"",
				"Host: checkout.example.com",
				`Full URL: ${url}`,
				"",
				"Open this URL in your browser?",
			].join("\n"),
			["Open", "Decline"],
			{ signal: undefined },
		);
		expect(mocks.open).toHaveBeenCalledWith(url);
		expect(onUrlAccepted).toHaveBeenCalledWith("payment-1");
		expect(result).toEqual({ action: "accept" });
	});

	it("rejects URL mode when the client advertised form-only support", async () => {
		const { handleElicitationRequest } = await import("../src/elicitation-handler.ts");
		const ui = { select: mock(() => {}), input: mock(() => {}), notify: mock(() => {}) };

		await expect(
			handleElicitationRequest(
				{ serverName: "demo", ui: ui as any, allowUrl: false },
				request({
					mode: "url",
					message: "Authorize",
					elicitationId: "auth-1",
					url: "https://example.com/authorize",
				}),
			),
		).rejects.toMatchObject({ code: -32602 });
		expect(ui.select).not.toHaveBeenCalled();
	});

	it("rejects URL schemes that cannot be opened safely in a browser", async () => {
		const { handleElicitationRequest } = await import("../src/elicitation-handler.ts");
		const ui = { select: mock(() => {}), input: mock(() => {}), notify: mock(() => {}) };

		await expect(
			handleElicitationRequest(
				{ serverName: "demo", ui: ui as any, allowUrl: true },
				request({
					mode: "url",
					message: "Open a file",
					elicitationId: "file-1",
					url: "file:///etc/passwd",
				}),
			),
		).rejects.toMatchObject({ code: -32602 });
		expect(ui.select).not.toHaveBeenCalled();
		expect(mocks.open).not.toHaveBeenCalled();
	});

	it("cancels URL elicitation when the browser cannot be opened", async () => {
		const { handleElicitationRequest } = await import("../src/elicitation-handler.ts");
		mocks.open.mockRejectedValueOnce(new Error("no browser"));
		const ui = {
			select: mock().mockResolvedValueOnce("Open"),
			input: mock(() => {}),
			notify: mock(() => {}),
		};

		const result = await handleElicitationRequest(
			{ serverName: "demo", ui: ui as any, allowUrl: true },
			request({
				mode: "url",
				message: "Authorize",
				elicitationId: "auth-1",
				url: "https://example.com/authorize",
			}),
		);

		expect(result).toEqual({ action: "cancel" });
		expect(ui.notify).toHaveBeenCalledWith(expect.stringContaining("no browser"), "error");
	});

	it("supports every primitive form field, defaults, and omission", async () => {
		const { handleElicitationRequest } = await import("../src/elicitation-handler.ts");
		const ui = {
			select: mock()
				.mockResolvedValueOnce("Continue")
				.mockResolvedValueOnce("Use default")
				.mockResolvedValueOnce("Medium (medium)")
				.mockResolvedValueOnce("No")
				.mockResolvedValueOnce("Enter value")
				.mockResolvedValueOnce("Choose values")
				.mockResolvedValueOnce("Red")
				.mockResolvedValueOnce("Done")
				.mockResolvedValueOnce("Omit")
				.mockResolvedValueOnce("Submit"),
			input: mock().mockResolvedValueOnce("42"),
			notify: mock(() => {}),
		};

		const result = await handleElicitationRequest(
			{ serverName: "demo", ui: ui as any, allowUrl: true },
			request({
				mode: "form",
				message: "Configure the operation",
				requestedSchema: {
					type: "object",
					properties: {
						title: { type: "string", default: "Untitled" },
						priority: {
							type: "string",
							oneOf: [
								{ const: "low", title: "Low" },
								{ const: "medium", title: "Medium" },
							],
						},
						enabled: { type: "boolean" },
						count: { type: "integer", minimum: 1, maximum: 100 },
						colors: {
							type: "array",
							items: { type: "string", enum: ["Red", "Blue"] },
							minItems: 1,
						},
						note: { type: "string" },
					},
					required: ["priority", "enabled", "count", "colors"],
				},
			}),
		);

		expect(result).toEqual({
			action: "accept",
			content: {
				title: "Untitled",
				priority: "medium",
				enabled: false,
				count: 42,
				colors: ["Red"],
			},
		});
	});

	for (const abortAt of ["field prompt", "review"]) {
		it(`cancels when the request aborts at the ${abortAt}`, async () => {
			const { handleElicitationRequest } = await import("../src/elicitation-handler.ts");
			const controller = new AbortController();
			const signals: (AbortSignal | undefined)[] = [];
			// Answers as if the user was late: the abort lands while the dialog is open.
			const answer = (stage: string, value: string) => {
				if (stage === abortAt) controller.abort();
				return value;
			};
			const ui = {
				select: mock(async (title: string, _options: string[], opts?: { signal?: AbortSignal }) => {
					signals.push(opts?.signal);
					if (title.startsWith("MCP Input Request")) return "Continue";
					if (title.startsWith("Review")) return answer("review", "Submit");
					return answer("field prompt", "Enter value");
				}),
				input: mock(async () => "octocat"),
				notify: mock(() => {}),
			};

			const result = await handleElicitationRequest(
				{ serverName: "demo", ui: ui as any, allowUrl: true },
				request({
					mode: "form",
					message: "Name?",
					requestedSchema: { type: "object", properties: { name: { type: "string" } } },
				}),
				controller.signal,
			);

			expect(result).toEqual({ action: "cancel" });
			expect(signals.every((signal) => signal !== undefined)).toBe(true);
		});
	}

	it("does not open the URL when the agent run aborts during the dialog", async () => {
		const { handleElicitationRequest } = await import("../src/elicitation-handler.ts");
		const controller = new AbortController();
		const ui = {
			select: mock(async () => {
				controller.abort();
				return "Open";
			}),
			notify: mock(() => {}),
		};

		const result = await handleElicitationRequest(
			{ serverName: "demo", ui: ui as any, allowUrl: true, getSignal: () => controller.signal },
			request({ mode: "url", message: "Go", url: "https://example.com", elicitationId: "e1" }),
		);

		expect(result).toEqual({ action: "cancel" });
		expect(mocks.open).not.toHaveBeenCalled();
	});

	it("does not accept when the request aborts while the browser opens", async () => {
		const { handleElicitationRequest } = await import("../src/elicitation-handler.ts");
		const controller = new AbortController();
		mocks.open.mockImplementation(async () => {
			controller.abort();
			return undefined as any;
		});
		const onUrlAccepted = mock(() => {});
		const ui = { select: mock(async () => "Open"), notify: mock(() => {}) };

		const result = await handleElicitationRequest(
			{ serverName: "demo", ui: ui as any, allowUrl: true, onUrlAccepted },
			request({ mode: "url", message: "Go", url: "https://example.com", elicitationId: "e1" }),
			controller.signal,
		);

		expect(result).toEqual({ action: "cancel" });
		expect(onUrlAccepted).not.toHaveBeenCalled();
	});
});
