/**
 * data.ts — shared Pi model data layer
 *
 * Two data sources, each its own cached DataSource:
 *   - modelgrep (coding-sorted catalog) — ~/.cache/pi/modelgrep.json (TTL 24h):
 *     context, cost, modalities, capabilities, coding-percentile score, rank.
 *   - BenchLM — ~/.cache/pi/benchlm.json: fallback overall score when modelgrep
 *     has no benchmark for a model (see lookupBenchmark).
 *
 * Cache files are shared across all Pi extensions — whichever extension loads
 * first populates the cache; subsequent extensions read from disk.
 *
 * Usage:
 *   import { modelgrep } from "./data.ts";
 *
 *   const catalog = await modelgrep.get();   // async, fetches if stale
 *   const catalog = modelgrep.getCached();   // sync, disk-only, no fetch
 *
 *   import { lookupModelsDev, lookupBenchmark } from "./data.ts";
 */

import { join } from "node:path";
import { writeFileAtomicSync } from "@xynogen/pix-runtime/atomic-write";
import { existsSync, readFile, readFileSync } from "@xynogen/pix-runtime/fs";
import { ioTimeoutMs, ioTimeoutSignal } from "@xynogen/pix-runtime/io";
import { cacheDir } from "@xynogen/pix-runtime/paths";

// ── Types ────────────────────────────────────────────────────────────────────

export interface ModelsDevModel {
	id: string;
	name?: string;
	reasoning?: boolean;
	modalities?: { input?: string[]; output?: string[] };
	limit?: { context?: number; output?: number };
	cost?: {
		input?: number;
		output?: number;
		cache_read?: number;
		cache_write?: number;
	};
}

export type ModelsDevApi = Record<string, { models?: Record<string, ModelsDevModel> }>;

export interface BenchmarkEntry {
	rank: number;
	model: string;
	creator: string;
	sourceType?: string;
	overallScore: number | null;
	categoryScores?: Record<string, number | null>;
	inputPrice: number | null;
	outputPrice: number | null;
}

export interface ModelGrepModel {
	id: string;
	name?: string;
	context_length?: number;
	pricing?: { input?: number; output?: number; cache_read?: number; cache_write?: number };
	modality?: { input?: string[]; output?: string[] };
	capabilities?: { reasoning?: boolean };
	benchmarks?: {
		artificial_analysis?: {
			// AA Intelligence Index — authoritative 9-eval composite (~0–65 range).
			intelligence?: number | null;
			coding?: number | null; // 0–100 index
			agentic?: number | null; // 0–100 index
			gpqa?: number | null; // 0–1
			scicode?: number | null; // 0–1
			tau2?: number | null; // 0–1
			hle?: number | null; // 0–1
		};
	};
}

interface ModelGrepResponse {
	data: ModelGrepModel[];
}

// ── DataSource ───────────────────────────────────────────────────────────────

interface DataSourceOptions<T> {
	url: string | (() => string);
	headers?: () => Record<string, string> | undefined;
	cachePath: string;
	ttlMs?: number;
	timeoutMs?: number;
	parse: (raw: unknown) => T;
	parseCache: (data: unknown) => T;
	empty: T;
	label: string;
	skip?: () => boolean;
	/**
	 * Optional override for sources that need multiple requests (pagination).
	 * Returns the merged raw payload, which is then handed to `parse`/cached
	 * exactly as a single response would be.
	 */
	fetchRaw?: (
		url: string,
		headers: Record<string, string> | undefined,
		timeoutMs: number,
	) => Promise<unknown>;
}

export class DataSource<T> {
	private _mem: T | null = null;
	private _inflight: Promise<T> | null = null;
	private readonly opts: Required<Omit<DataSourceOptions<T>, "timeoutMs">> & {
		timeoutMs?: number;
	};

	constructor(opts: DataSourceOptions<T>) {
		this.opts = {
			ttlMs: 24 * 60 * 60 * 1000,
			headers: () => undefined,
			skip: () => false,
			fetchRaw: defaultFetchRaw,
			...opts,
		};
	}

	async get(): Promise<T> {
		if (this._inflight) return this._inflight;
		this._inflight = this._load().finally(() => {
			this._inflight = null;
		});
		return this._inflight;
	}

	getCached(): T {
		if (this._mem) return this._mem;
		try {
			if (existsSync(this.opts.cachePath)) {
				const raw = JSON.parse(readFileSync(this.opts.cachePath, "utf-8")) as {
					data: unknown;
				};
				this._mem = this.opts.parseCache(raw.data);
				return this._mem;
			}
		} catch {
			// No cache file or parse error — return empty, not fatal
		}
		return this.opts.empty;
	}

	private async _load(): Promise<T> {
		if (this.opts.skip()) {
			this._mem = this.opts.empty;
			return this.opts.empty;
		}
		const cached = await this._readCache();
		if (cached !== undefined && Date.now() - cached.ts < this.opts.ttlMs) {
			const val = this.safeParseCache(cached.data);
			if (val !== undefined) {
				this._mem = val;
				return val;
			}
		}
		try {
			const url = typeof this.opts.url === "function" ? this.opts.url() : this.opts.url;
			const raw = await this.opts.fetchRaw(
				url,
				this.opts.headers(),
				this.opts.timeoutMs ?? ioTimeoutMs(),
			);
			const val = this.opts.parse(raw);
			this._mem = val;
			void this._writeCache(raw);
			return val;
		} catch {
			// ponytail: cache refresh is best-effort; callers already receive stale or empty data.
			// Raw console output corrupts Pi's active TUI editor, so fallback stays silent.
			const val = cached === undefined ? undefined : this.safeParseCache(cached.data);
			if (val !== undefined) {
				this._mem = val;
				return val;
			}
			return this.opts.empty;
		}
	}

	/** A cache in an old or broken shape counts as absent: refetch, never throw. */
	private safeParseCache(data: unknown): T | undefined {
		try {
			return this.opts.parseCache(data);
		} catch {
			return undefined;
		}
	}

	private async _readCache(): Promise<{ ts: number; data: unknown } | undefined> {
		try {
			const raw = await readFile(this.opts.cachePath, "utf8");
			const parsed = JSON.parse(raw) as { ts: number; data: unknown };
			if (typeof parsed.ts !== "number") return undefined;
			return parsed;
		} catch {
			return undefined;
		}
	}

	private async _writeCache(data: unknown): Promise<void> {
		try {
			// Atomic (creates parent dirs): two Pi processes refreshing at once must
			// not leave torn JSON.
			writeFileAtomicSync(this.opts.cachePath, JSON.stringify({ ts: Date.now(), data }), 0o644);
		} catch {
			// Write failure is non-fatal — stale cache used on next run
		}
	}
}

/** Single-request raw fetch — the default DataSource fetch strategy. */
async function defaultFetchRaw(
	url: string,
	headers: Record<string, string> | undefined,
	timeoutMs: number,
): Promise<unknown> {
	const response = await fetch(url, { signal: ioTimeoutSignal(undefined, timeoutMs), headers });
	if (!response.ok) throw new Error(`fetch failed: ${response.status}`);
	return response.json();
}

const MODELGREP_PAGE = 200; // modelgrep hard page-size cap
const MODELGREP_MAX_PAGES = 10; // safety bound (~2000 models)

interface ModelGrepPage {
	data?: ModelGrepModel[];
	meta?: { has_more?: boolean; next_offset?: number };
}

/**
 * Paginating fetch for modelgrep: walks `meta.has_more`/`next_offset` and
 * merges every page into one `{ data }` payload so `parse` and the cache see
 * the full catalog as a single response. `url` already carries the query
 * (sort/limit); we only append `&offset=`.
 */
async function fetchModelGrepAll(
	url: string,
	headers: Record<string, string> | undefined,
	timeoutMs: number,
): Promise<{ data: ModelGrepModel[] }> {
	const all: ModelGrepModel[] = [];
	let offset = 0;
	for (let page = 0; page < MODELGREP_MAX_PAGES; page++) {
		const sep = url.includes("?") ? "&" : "?";
		const res = (await defaultFetchRaw(
			`${url}${sep}offset=${offset}`,
			headers,
			timeoutMs,
		)) as ModelGrepPage;
		if (res.data?.length) all.push(...res.data);
		if (!res.meta?.has_more) break;
		offset = res.meta.next_offset ?? offset + MODELGREP_PAGE;
	}
	return { data: all };
}

// ── Cache dir ─────────────────────────────────────────────────────────────────

export const CACHE_DIR = cacheDir();

// ── Data sources ──────────────────────────────────────────────────────────────

export const modelgrep = new DataSource<ModelGrepModel[]>({
	label: "modelgrep",
	url: `https://modelgrep.com/api/v1/models?sort=coding&order=desc&limit=${MODELGREP_PAGE}`,
	cachePath: join(CACHE_DIR, "modelgrep.json"),
	fetchRaw: fetchModelGrepAll,
	parse: (raw) => (raw as ModelGrepResponse).data ?? [],
	parseCache: (data) => (data as ModelGrepResponse)?.data ?? [],
	empty: [],
});

// ── BenchLM (fallback coding-score source) ────────────────────────────────────
// Upstream `benchlm.ai` ships a 0–100 `overallScore` per model with category
// breakdown (coding/agentic/reasoning/…). Used as a fallback when modelgrep's
// `benchmarks.artificial_analysis` is null (current state). Same name as
// before the 4dfb443 swap.
interface BenchLMCategoryScores {
	coding?: number | null;
	agentic?: number | null;
	reasoning?: number | null;
}

interface BenchLMRawEntry {
	rank: number;
	model: string;
	creator?: string;
	overallScore: number | null;
	categoryScores?: BenchLMCategoryScores;
}

interface BenchLMResponse {
	lastUpdated?: string;
	mode?: string;
	models?: BenchLMRawEntry[];
}

export const benchlm = new DataSource<BenchLMRawEntry[]>({
	label: "benchlm",
	url: "https://benchlm.ai/api/data/leaderboard",
	cachePath: join(CACHE_DIR, "benchlm.json"),
	parse: (raw) => (raw as BenchLMResponse).models ?? [],
	parseCache: (data) => (data as BenchLMResponse)?.models ?? [],
	empty: [],
});

// ── Lookup helpers ─────────────────────────────────────────────────────────────

function normalize(id: string): string {
	return id
		.toLowerCase()
		.replace(/[:@].*$/, "") // routing suffix (:nitro, @date)
		.replace(/[._]/g, "-") // fold separators: modelgrep `4.5` ↔ Pi routing `4-5`
		.replace(/-\d{8}$/, ""); // trailing -YYYYMMDD
}

/** Slug = model id without its maker/provider prefix. */
function slugOf(id: string): string {
	return id.includes("/") ? id.slice(id.lastIndexOf("/") + 1) : id;
}

// Suffixes that name a variant of the same model. Anything else (-mini, -pro,
// -max, -deep-research) is a different model with its own price and limits.
const VARIANT_SUFFIX =
	/-(?:thinking|preview|latest|none|minimal|low|medium|high|xhigh|\d{8}|\d{4}-\d{2}-\d{2})$/;

/** The id, then the id with each known variant suffix peeled off, longest first. */
function variantsOf(id: string): string[] {
	const shorter = id.replace(VARIANT_SUFFIX, "");
	return shorter === id ? [id] : [id, ...variantsOf(shorter)];
}

/**
 * Generic normalized-index lookup: exact slug → normalized slug → known variant
 * of either side. Handles routing suffixes (`:nitro`, `@date`, `-YYYYMMDD`)
 * and maker prefixes (e.g. `tencent/hy3-preview:nitro` → `hy3-preview`).
 */
function findInIndex<T>(id: string, index: Map<string, T>): T | undefined {
	const stripped = slugOf(id);
	const direct = index.get(stripped);
	if (direct) return direct;
	const norm = normalize(stripped);
	for (const candidate of variantsOf(norm)) {
		const value = index.get(candidate);
		if (value) return value;
	}
	for (const [key, value] of index) {
		if (variantsOf(key).includes(norm)) return value;
	}
	return undefined;
}

export function lookupInIndex(
	id: string,
	index: Map<string, ModelsDevModel>,
): ModelsDevModel | undefined {
	return findInIndex(id, index);
}

function toModelsDevModel(g: ModelGrepModel): ModelsDevModel {
	return {
		id: slugOf(g.id),
		name: g.name,
		reasoning: g.capabilities?.reasoning,
		modalities: g.modality,
		limit: { context: g.context_length },
		cost: {
			input: g.pricing?.input,
			output: g.pricing?.output,
			cache_read: g.pricing?.cache_read,
			cache_write: g.pricing?.cache_write,
		},
	};
}

export function buildModelsDevIndex(source: ModelGrepModel[]): Map<string, ModelsDevModel> {
	const index = new Map<string, ModelsDevModel>();
	for (const g of source) {
		const m = toModelsDevModel(g);
		if (!index.has(m.id)) index.set(m.id, m);
		const norm = normalize(m.id);
		if (!index.has(norm)) index.set(norm, m);
	}
	return index;
}

// Derived indexes, keyed on the identity of the arrays `getCached()` returns: it
// hands back the same array until a load replaces it. Entries are shared between
// lookups, so callers must not mutate them.
const modelsDevIndexes = new WeakMap<ModelGrepModel[], Map<string, ModelsDevModel>>();

export function lookupModelsDev(_provider: string, id: string): ModelsDevModel | undefined {
	// Provider prefix differs between Pi routing (cc/ds/openrouter) and modelgrep
	// (anthropic/tencent), so join on the model slug only via the normalized index.
	const source = modelgrep.getCached();
	let index = modelsDevIndexes.get(source);
	if (!index) {
		index = buildModelsDevIndex(source);
		modelsDevIndexes.set(source, index);
	}
	return findInIndex(id, index);
}

/**
 * Minimal fields off a registered Pi model (Model<Api> or a models.json entry).
 * Used to fill catalog gaps for private / gateway models the modelgrep catalog
 * never lists, so the footer and picker still show real ctx/$ for them.
 */
export type RegisteredModelMeta = {
	id?: string;
	name?: string;
	reasoning?: boolean;
	/** Input modalities when present (`["text"]`, `["text","image"]`). */
	input?: string[];
	contextWindow?: number;
	maxTokens?: number;
	cost?: {
		input?: number;
		output?: number;
		cacheRead?: number;
		cacheWrite?: number;
		cache_read?: number;
		cache_write?: number;
	};
};

/** True when cost carries at least one known input/output rate (free `0` counts). */
function costKnown(cost: ModelsDevModel["cost"] | undefined): boolean {
	if (!cost) return false;
	return cost.input != null || cost.output != null;
}

/** Map a registered Pi model into the shared ModelsDevModel shape. */
export function fromRegisteredModel(
	reg: RegisteredModelMeta | undefined | null,
): ModelsDevModel | undefined {
	if (!reg) return undefined;
	const hasCost = costKnown(reg.cost as ModelsDevModel["cost"]);
	if (!reg.id && !reg.name && reg.contextWindow == null && !hasCost) return undefined;

	const entry: ModelsDevModel = { id: reg.id ? slugOf(reg.id) : "unknown" };
	if (reg.name) entry.name = reg.name;
	if (reg.reasoning != null) entry.reasoning = reg.reasoning;
	if (reg.input?.length) entry.modalities = { input: reg.input };
	if (reg.contextWindow != null || reg.maxTokens != null) {
		entry.limit = { context: reg.contextWindow, output: reg.maxTokens };
	}
	if (hasCost) {
		entry.cost = {
			input: reg.cost?.input,
			output: reg.cost?.output,
			cache_read: reg.cost?.cacheRead ?? reg.cost?.cache_read,
			cache_write: reg.cost?.cacheWrite ?? reg.cost?.cache_write,
		};
	}
	return entry;
}

/**
 * Prefer modelgrep catalog fields; fill missing cost/context from a registered
 * Pi model so private gateways still show real $/1M rates and ctx size.
 */
export function mergeModelsDev(
	catalog: ModelsDevModel | undefined,
	registered: RegisteredModelMeta | undefined | null,
): ModelsDevModel | undefined {
	const reg = fromRegisteredModel(registered);
	if (!catalog) return reg;
	if (!reg) return catalog;

	const cost = costKnown(catalog.cost) ? catalog.cost : reg.cost;
	const context = catalog.limit?.context ?? reg.limit?.context;
	const output = catalog.limit?.output ?? reg.limit?.output;
	const limit =
		context != null || output != null ? { context, output } : (catalog.limit ?? reg.limit);

	return {
		...reg,
		...catalog,
		id: catalog.id || reg.id,
		name: catalog.name ?? reg.name,
		reasoning: catalog.reasoning ?? reg.reasoning,
		modalities: catalog.modalities ?? reg.modalities,
		limit,
		cost,
	};
}

/** Catalog lookup with registered-model fallback for cost/context. */
export function resolveModelsDev(
	provider: string,
	id: string,
	registered?: RegisteredModelMeta | null,
): ModelsDevModel | undefined {
	return mergeModelsDev(lookupModelsDev(provider, id), registered);
}

export async function fetchModelsDevIndex(): Promise<Map<string, ModelsDevModel>> {
	return buildModelsDevIndex(await modelgrep.get());
}

// Weighted blend, renormalized over present fields — a missing input dilutes
// only its own group, never zero-penalizes the whole score.
function blend(parts: [number, number | null | undefined][]): number | null {
	let weighted = 0;
	let present = 0;
	for (const [w, v] of parts) {
		if (v == null) continue;
		weighted += w * v;
		present += w;
	}
	return present === 0 ? null : weighted / present;
}

const frac = (v: number | null | undefined) => (v == null ? null : v / 100);

// AA Intelligence Index ceiling — current leader (Claude Fable 5) scores ~65,
// so /65 maps the index to ~0–100 with headroom and no clipping.
const INTELLIGENCE_MAX = 65;
// Fallback calibration. For the models that carry the index AND the raw benches
// (deduped overlap, n=29), we fit our heuristic (0–1) to the rescaled index via
// least-squares:
//   index100 ≈ SLOPE·heuristic + INTERCEPT
// Heuristic weights below + this line were jointly tuned against the index
// (R²=0.901, LOOCV-RMSE 6.55pt). Applying it to index-less models maps their
// heuristic onto the SAME scale as real index scores — a data-fit, not a
// guessed penalty. Refit if the catalog or weights change.
const FALLBACK_SLOPE = 120.6;
const FALLBACK_INTERCEPT = -10.6;
const clamp01to100 = (x: number) => Math.max(0, Math.min(100, x));

// Our coding/agentic-weighted heuristic from the raw evals (each used once —
// no double-counting with the index). Weights tuned against the AA index:
// agentic-heavy (.60) since tool-call matters most, coding (.30), reasoning a
// .10 tiebreaker. Sub-weights likewise fit — tau2 dominates the agentic group.
function heuristicScore(
	aa: NonNullable<NonNullable<ModelGrepModel["benchmarks"]>["artificial_analysis"]>,
): number | null {
	const coding = blend([
		[0.6, frac(aa.coding)],
		[0.4, aa.scicode],
	]);
	const agentic = blend([
		[0.7, aa.tau2],
		[0.3, frac(aa.agentic)],
	]);
	const reasoning = blend([
		[0.6, aa.gpqa],
		[0.4, aa.hle],
	]);
	return blend([
		[0.3, coding],
		[0.6, agentic],
		[0.1, reasoning],
	]);
}

// Model score 0–100. Prefer AA's Intelligence Index (authoritative 9-eval
// composite); when absent, map our heuristic onto the index scale via the
// fitted line. Null only when nothing is benchmarked.
function codingScore(bench: NonNullable<ModelGrepModel["benchmarks"]>): number | null {
	const aa = bench.artificial_analysis ?? {};
	if (aa.intelligence != null) {
		return Math.round((aa.intelligence / INTELLIGENCE_MAX) * 100);
	}
	const h = heuristicScore(aa);
	return h == null ? null : Math.round(clamp01to100(FALLBACK_SLOPE * h + FALLBACK_INTERCEPT));
}

function buildBenchIndex(
	models: ModelGrepModel[],
	bench: BenchLMRawEntry[],
): Map<string, BenchmarkEntry> {
	const index = new Map<string, BenchmarkEntry>();
	// BenchLM lookup table: normalized benchlm name → entry, indexed in source
	// order (highest score first when ties exist).
	const benchlmByNorm = new Map<string, BenchLMRawEntry[]>();
	for (const b of bench) {
		const k = normalizeBenchlmName(b.model);
		if (!k) continue;
		const arr = benchlmByNorm.get(k) ?? [];
		arr.push(b);
		benchlmByNorm.set(k, arr);
	}

	// Rank by our computed score (desc); unscored sink to the bottom, holding
	// source order among themselves.
	const scored = models.map((g) => {
		const fromAA = g.benchmarks ? codingScore(g.benchmarks) : null;
		const score = fromAA ?? lookupBenchlmScore(g, benchlmByNorm);
		return { g, score };
	});
	scored.sort((a, b) => (b.score ?? -1) - (a.score ?? -1));
	scored.forEach(({ g, score }, i) => {
		const slug = slugOf(g.id);
		const entry: BenchmarkEntry = {
			rank: i + 1,
			model: g.name ?? g.id,
			creator: g.id.split("/")[0] ?? "",
			overallScore: score,
			inputPrice: g.pricing?.input ?? null,
			outputPrice: g.pricing?.output ?? null,
		};
		for (const k of [slug, normalize(slug)]) if (!index.has(k)) index.set(k, entry);
	});
	return index;
}

// Normalize a benchlm `model` field (e.g. "Claude Opus 4.8 (Max)") to a slug
// comparable to modelgrep ids (e.g. "claude-opus-4-8"). Drops parenthesized
// variants, lowercases, folds . _ space → -, strips leading/trailing dashes.
function normalizeBenchlmName(name: string): string {
	return name
		.replace(/\s*\([^)]*\)\s*/g, " ") // drop "(Max)", "(High)", etc.
		.toLowerCase()
		.replace(/[._\s]+/g, "-")
		.replace(/-+/g, "-")
		.replace(/^-|-$/g, "");
}

// Try to find a benchlm score for a modelgrep model. Match strategy:
//   1. exact normalized match of modelgrep slug
//   2. known variant suffix on either side (claude-opus-4-8 ↔ …-thinking)
//   3. if multiple benchlm entries match, return the highest score
function lookupBenchlmScore(
	g: ModelGrepModel,
	benchlmByNorm: Map<string, BenchLMRawEntry[]>,
): number | null {
	const slug = slugOf(g.id);
	const norm = normalize(slug);

	// Collect candidates: exact match + known variants (either side).
	const candidates: BenchLMRawEntry[] = [];
	const variants = variantsOf(norm);
	for (const [key, entries] of benchlmByNorm) {
		if (variants.includes(key) || variantsOf(key).includes(norm)) candidates.push(...entries);
	}
	if (candidates.length === 0) return null;

	// Best entry = highest overallScore. Sort by score desc, then by slug
	// length asc (prefer base name over suffix variants on a tie).
	const sorted = [...candidates].sort((a, b) => {
		const sa = a.overallScore ?? -Infinity;
		const sb = b.overallScore ?? -Infinity;
		if (sa !== sb) return sb - sa;
		return normalizeBenchlmName(a.model).length - normalizeBenchlmName(b.model).length;
	});
	const best = sorted[0];
	if (!best) return null;
	return best.overallScore ?? null;
}

/**
 * Price per 1M tokens as `$3/$15` (input/output), `free` when both are 0, or
 * undefined when both are unknown so each caller picks its own marker.
 * Decimals show only when needed: `$0.25/$1.25`.
 */
export function formatCost(input?: number, output?: number): string | undefined {
	if (input == null && output == null) return undefined;
	const i = input ?? 0;
	const o = output ?? 0;
	if (i === 0 && o === 0) return "free";
	const usd = (n: number) => `$${Number.isInteger(n) ? n : n.toFixed(2).replace(/0+$/, "")}`;
	return `${usd(i)}/${usd(o)}`;
}

/** Map a benchmark score (0–100) to a semantic color token. */
export function benchScoreColor(
	score: number | null | undefined,
): "success" | "warning" | "error" | "muted" {
	if (score == null) return "muted";
	if (score >= 80) return "success";
	if (score >= 60) return "warning";
	return "error";
}

let benchCache:
	| {
			models: ModelGrepModel[];
			bench: BenchLMRawEntry[];
			index: Map<string, BenchmarkEntry>;
	  }
	| undefined;

export function lookupBenchmark(modelName: string): BenchmarkEntry | undefined {
	const models = modelgrep.getCached();
	const bench = benchlm.getCached();
	if (benchCache?.models !== models || benchCache.bench !== bench) {
		benchCache = { models, bench, index: buildBenchIndex(models, bench) };
	}
	return findInIndex(modelName, benchCache.index);
}
