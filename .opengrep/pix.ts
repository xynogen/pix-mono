// Samples for pix.yaml, never run. `ruleid` must match the next line, `ok` must not.

async function save(path: string) {
	// ruleid: pix-tool-param-write
	await writeFile(path, "x");
}

async function saveChecked(path: string) {
	const checked = await validateOutputPath(path);
	if (!checked.ok) throw new Error(checked.reason);
	// ok: pix-tool-param-write
	await writeFile(path, "x");
}

pi.registerTool({
	name: "bad",
	async execute(_id, params, signal) {
		// ruleid: pix-tool-param-regexp
		new RegExp(params.pattern, "i");
		// ruleid: pix-tool-param-write
		writeFileAtomicSync(params.path, "x");
		// ruleid: pix-tool-param-fetch
		await fetch(params.url, { signal });
		// ruleid: pix-shell-string
		await runBinary("bash", ["-c", params.command]);
		// ruleid: pix-shell-string
		Bun.spawn(["sh", "-c", `ls ${params.path}`]);
		// ruleid: pix-shell-string
		await Bun.$`ls ${{ raw: params.path }}`;
		// ruleid: pix-shell-string
		await $`ls ${{ raw: params.path }}`;
		await save(params.path);
	},
});

pi.registerTool({
	name: "bad_nested",
	async execute(_id: string, params: Params, signal: AbortSignal | undefined) {
		const { pattern, path } = params;
		// ruleid: pix-tool-param-regexp
		new RegExp(`^${pattern}$`);
		return runToolExecution({
			signal,
			execute: async () => {
				// ruleid: pix-tool-param-write
				await writeFile(path, "x");
			},
		});
	},
});

pi.registerTool({
	name: "bad_arrow",
	// ruleid: pix-tool-param-fetch
	execute: (_id, params) => fetch(new URL(params.url)),
});

pi.registerTool({
	name: "good",
	async execute(_id, params, signal) {
		// ok: pix-tool-param-regexp
		new RegExp(params.pattern.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
		const terms = params.terms.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
		// ok: pix-tool-param-regexp
		new RegExp(terms.join("|"), "i");
		assertEnvName(params.name);
		// ok: pix-tool-param-regexp
		new RegExp(`^${params.name}=`);
		const checked = await validateOutputPath(params.path);
		if (!checked.ok) throw new Error(checked.reason);
		// ok: pix-tool-param-write
		await writeFile(params.path, "x");
		// ok: pix-tool-param-write
		await writeFile(safeDestination(root, params.file), "x");
		await saveChecked(params.output);
		// ok: pix-tool-param-fetch
		await fetchPublic(params.url, { signal });
		// ok: pix-tool-param-fetch
		await fetch("https://api.example.com", { body: JSON.stringify({ url: params.url }) });
		// ok: pix-shell-string
		await runBinary("rg", ["-c", params.pattern]);
		// ok: pix-shell-string
		await runBinary("bash", ["-c", "exit 0"]);
		// ok: pix-shell-string
		await Bun.$`ls ${params.path}`;
	},
});

const provider = {
	async fetch(request: FetchRequest): Promise<FetchResponse> {
		// ruleid: pix-tool-param-fetch
		await fetch(request.url, { signal: request.signal });
		// ok: pix-tool-param-fetch
		return fetchPublic(request.url, { signal: request.signal });
	},
};

async function fetchChecked(request: FetchRequest) {
	const url = request.url;
	await assertPublicUrl(url, request.signal);
	// ok: pix-tool-param-fetch
	return fetch(url, { redirect: "manual" });
}

function dynamicCode(code: string) {
	// ruleid: pix-dynamic-code
	eval(code);
	// ruleid: pix-dynamic-code
	new Function(code);
	// ruleid: pix-dynamic-code
	vm.runInNewContext(code);
	// ok: pix-dynamic-code
	JSON.parse(code);
}

function tls() {
	// ruleid: pix-tls-off
	process.env.NODE_TLS_REJECT_UNAUTHORIZED = "0";
	// ruleid: pix-tls-off
	spawnBinary("node", [], { env: { NODE_TLS_REJECT_UNAUTHORIZED: "0" } });
	// ruleid: pix-tls-off
	request({ host: "example.com", rejectUnauthorized: false });
	// ok: pix-tls-off
	request({ host: "example.com", rejectUnauthorized: true });
}
