/**
 * Structured-data gatherer: free public data (Census CBP size bands, SEC XBRL comps) turned into
 * ResearchSources plus deterministic Vega-Lite exhibits. The model only picks the NAICS code and
 * comp tickers; every number and chart spec is built in code. Never throws.
 */
import { generateAtlasText, utilityReasoning } from "./llm";
import { parseChartSpec } from "./chart-spec";
import { findNaics, getSizeProfile, type NaicsCandidate, type SizeProfileResult } from "./data/census-cbp";
import {
  getCompanyFinancials,
  getCompsFinancials,
  resolveCompany,
  type CompanyFinancialsResult,
} from "./data/sec-xbrl";
import type { ResearchSource } from "./types";

export interface StructuredData {
  sources: ResearchSource[];
  exhibits: string[];
}

export interface StructuredDataOptions {
  mode: "market" | "company";
  subject: string;
  signal?: AbortSignal;
}

const DEFAULT_BUDGET_MS = 25_000;
const SCHEMA = "https://vega.github.io/schema/vega-lite/v6.json";
const EMPTY = (): StructuredData => ({ sources: [], exhibits: [] });

let warned = false;
function warnOnce(message: string, err?: unknown) {
  if (warned) return;
  warned = true;
  console.warn(`[structured-data] ${message}`, err instanceof Error ? err.message : "");
}
/** Test hook. */
export function resetStructuredDataWarning() {
  warned = false;
}

function budgetMs(): number {
  const n = Number(process.env.ATLAS_STRUCTURED_DATA_BUDGET_MS);
  return Number.isFinite(n) && n > 0 ? n : DEFAULT_BUDGET_MS;
}

/** Rejects/aborts with the given signal; connectors take no signal so we race them. */
function raceAbort<T>(work: Promise<T>, signal: AbortSignal): Promise<T> {
  if (signal.aborted) return Promise.reject(new Error("aborted"));
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(new Error("aborted"));
    signal.addEventListener("abort", onAbort, { once: true });
    work.then(
      (v) => {
        signal.removeEventListener("abort", onAbort);
        resolve(v);
      },
      (e) => {
        signal.removeEventListener("abort", onAbort);
        reject(e);
      },
    );
  });
}

function parseJsonObject(text: string): Record<string, unknown> | null {
  const cleaned = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, "");
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try {
    const v = JSON.parse(cleaned.slice(start, end + 1));
    return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

async function askPlanner(system: string, user: string, signal: AbortSignal) {
  const text = await generateAtlasText({
    system,
    messages: [{ role: "user", content: user }],
    temperature: 0,
    maxOutputTokens: 800,
    model: process.env.OPENROUTER_PLANNER_MODEL || process.env.OPENROUTER_MODEL,
    signal,
    jsonMode: true,
    reasoningEffort: utilityReasoning(),
  });
  return parseJsonObject(text);
}

const TICKER_RE = /^[A-Z][A-Z.\-]{0,5}$/;

function cleanTickers(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const out: string[] = [];
  for (const v of value) {
    const t = typeof v === "string" ? v.trim().toUpperCase() : "";
    if (TICKER_RE.test(t) && !out.includes(t)) out.push(t);
  }
  return out.slice(0, 6);
}

async function planMarket(subject: string, candidates: NaicsCandidate[], signal: AbortSignal) {
  const list = candidates.map((c) => `${c.code}: ${c.label}`).join("\n") || "(none)";
  const parsed = await askPlanner(
    'You help a private-equity researcher. Reply with JSON only: {"naics": string|null, "tickers": string[]}. ' +
      '"naics" must be one code copied exactly from the candidate list that best matches the market, or null if none fit. ' +
      '"tickers" are 3 to 6 US-listed public companies (ticker symbols) most comparable to the market; omit if unsure.',
    `Market: ${subject}\n\nNAICS candidates:\n${list}`,
    signal,
  );
  const code = typeof parsed?.naics === "string" ? parsed.naics.trim() : "";
  const naics = candidates.find((c) => c.code === code)?.code ?? null;
  return { naics, tickers: cleanTickers(parsed?.tickers) };
}

async function planCompanyIndustry(subject: string, signal: AbortSignal): Promise<string | null> {
  const kw = await askPlanner(
    'Reply with JSON only: {"industry": string} - a 2 to 4 word plain-English industry description for this company.',
    `Company: ${subject}`,
    signal,
  );
  const industry = typeof kw?.industry === "string" ? kw.industry.trim() : "";
  if (!industry) return null;
  const candidates = await findNaics(industry);
  if (!candidates.length) return null;
  return (await planMarket(industry, candidates, signal)).naics;
}

// ---------- exhibits ----------

const cbpToken = (naics: string) => `[[src:census-cbp:${naics}]]`;
const secToken = (ticker: string) => `[[src:sec-xbrl:${ticker}]]`;

function fence(spec: Record<string, unknown>): string | null {
  const json = JSON.stringify(spec);
  const parsed = parseChartSpec(json);
  if (!parsed.ok) return null;
  return "```vega-lite\n" + JSON.stringify(spec, null, 2) + "\n```";
}

function round(n: number, d = 1) {
  const f = 10 ** d;
  return Math.round(n * f) / f;
}

interface CompPoint {
  ticker: string;
  growth: number | null;
  margin: number | null;
}

function compPoints(comps: CompanyFinancialsResult[]): CompPoint[] {
  const out: CompPoint[] = [];
  for (const c of comps) {
    const f = c.financials;
    if (!f) continue;
    const latest = [...f.years].reverse().find((y) => y.revenue && y.ebitdaApprox != null);
    out.push({
      ticker: f.company.ticker,
      growth: f.revenueCagrPct != null ? round(f.revenueCagrPct) : null,
      margin: latest ? round(((latest.ebitdaApprox as number) / (latest.revenue as number)) * 100) : null,
    });
  }
  return out;
}

export function buildExhibits(size: SizeProfileResult | null, comps: CompanyFinancialsResult[]): string[] {
  const exhibits: string[] = [];
  const add = (spec: Record<string, unknown>) => {
    const block = fence(spec);
    if (block) exhibits.push(block);
  };

  if (size?.chartRows?.length) {
    const p = size.profile;
    add({
      $schema: SCHEMA,
      title: `US establishments by employment size band, NAICS ${p.naics} (${p.year}) ${cbpToken(p.naics)}`,
      height: 280,
      data: { values: size.chartRows.map((r) => ({ band: r.band, establishments: r.establishments, share: r.sharePct })) },
      mark: "bar",
      encoding: {
        y: { field: "band", type: "nominal", sort: null, title: "Employees per establishment" },
        x: { field: "establishments", type: "quantitative", title: "Establishments" },
        tooltip: [
          { field: "band", type: "nominal" },
          { field: "establishments", type: "quantitative" },
          { field: "share", type: "quantitative", title: "Share of establishments (%)" },
        ],
      },
    });
  }

  const withFin = comps.filter((c) => c.financials);
  const points = compPoints(withFin);
  const tokens = (tickers: string[]) => tickers.map(secToken).join("");

  const full = points.filter((p) => p.growth != null && p.margin != null);
  if (full.length >= 3) {
    add({
      $schema: SCHEMA,
      title: `Public comps: revenue CAGR vs EBITDA-approx margin (%) ${tokens(full.map((p) => p.ticker))}`,
      height: 300,
      data: { values: full.map((p) => ({ ticker: p.ticker, growth: p.growth, margin: p.margin })) },
      encoding: {
        x: { field: "growth", type: "quantitative", title: "Revenue CAGR (%)" },
        y: { field: "margin", type: "quantitative", title: "EBITDA-approx margin (%)" },
      },
      layer: [
        {
          mark: { type: "point", filled: true, size: 90 },
          encoding: {
            tooltip: [
              { field: "ticker", type: "nominal" },
              { field: "growth", type: "quantitative", title: "Revenue CAGR (%)" },
              { field: "margin", type: "quantitative", title: "EBITDA-approx margin (%)" },
            ],
          },
        },
        { mark: { type: "text", dy: -10, align: "center" }, encoding: { text: { field: "ticker", type: "nominal" } } },
      ],
    });
  } else {
    const m = points.filter((p) => p.margin != null);
    if (m.length >= 1) {
      add({
        $schema: SCHEMA,
        title: `Public comps: EBITDA-approx margin, latest fiscal year (%) ${tokens(m.map((p) => p.ticker))}`,
        height: 240,
        data: { values: m.map((p) => ({ ticker: p.ticker, margin: p.margin })) },
        mark: "bar",
        encoding: {
          x: { field: "ticker", type: "nominal", sort: "-y", title: "Company" },
          y: { field: "margin", type: "quantitative", title: "EBITDA-approx margin (%)" },
          tooltip: [
            { field: "ticker", type: "nominal" },
            { field: "margin", type: "quantitative", title: "EBITDA-approx margin (%)" },
          ],
        },
      });
    }
  }

  const lineRows: { ticker: string; year: string; revenue: number }[] = [];
  const lineTickers: string[] = [];
  for (const c of withFin) {
    const f = c.financials!;
    const ys = f.years.filter((y) => y.revenue != null);
    if (ys.length < 2) continue;
    lineTickers.push(f.company.ticker);
    for (const y of ys) lineRows.push({ ticker: f.company.ticker, year: `FY${y.fiscalYear}`, revenue: round((y.revenue as number) / 1e9, 2) });
  }
  if (lineTickers.length) {
    add({
      $schema: SCHEMA,
      title: `Revenue by fiscal year ($bn) ${tokens(lineTickers)}`,
      height: 280,
      data: { values: lineRows },
      mark: { type: "line", point: true },
      encoding: {
        x: { field: "year", type: "ordinal", title: "Fiscal year" },
        y: { field: "revenue", type: "quantitative", title: "Revenue ($bn)" },
        color: { field: "ticker", type: "nominal", title: "Company" },
        tooltip: [
          { field: "ticker", type: "nominal" },
          { field: "year", type: "ordinal" },
          { field: "revenue", type: "quantitative", title: "Revenue ($bn)" },
        ],
      },
    });
  }
  return exhibits;
}

/**
 * Swap [[src:signal:key]] tokens for [n] using the final ranked source list (1-based).
 * Tokens whose source did not survive ranking are dropped.
 */
export function resolveExhibitCitations(exhibits: string[], rankedSources: ResearchSource[]): string[] {
  const find = (kind: string, key: string): number => {
    const idx = rankedSources.findIndex((s) =>
      kind === "sec-xbrl"
        ? s.signal === "sec-xbrl" && s.snippet.includes(`(${key})`)
        : s.signal === "census-cbp" && (s.title.includes(`NAICS ${key}`) || s.url.includes(`=${key}&`)),
    );
    return idx < 0 ? -1 : idx + 1;
  };
  return exhibits.map((block) => {
    // Collapse each consecutive run of tokens into sorted, de-duplicated [n][m].
    const replaced = block.replace(/(?:\[\[src:[a-z-]+:[^\]\s]+\]\])+/g, (run) => {
      const nums = new Set<number>();
      for (const m of run.matchAll(/\[\[src:([a-z-]+):([^\]\s]+)\]\]/g)) {
        const n = find(m[1], m[2]);
        if (n > 0) nums.add(n);
      }
      return [...nums].sort((a, b) => a - b).map((n) => `[${n}]`).join("");
    });
    return replaced.replace(/ +(?=["\\])/g, "");
  });
}

// ---------- gather ----------

async function marketFlow(subject: string, hasCensus: boolean, hasSec: boolean, signal: AbortSignal): Promise<StructuredData> {
  const candidates = hasCensus ? await raceAbort(findNaics(subject), signal) : [];
  if (!candidates.length && !hasSec) return EMPTY();
  if (!process.env.OPENROUTER_API_KEY) {
    warnOnce("OPENROUTER_API_KEY missing; skipping structured data planner");
    return EMPTY();
  }
  const plan = await raceAbort(planMarket(subject, candidates, signal), signal);
  const [size, comps] = await Promise.all([
    hasCensus && plan.naics ? raceAbort(getSizeProfile(plan.naics), signal).catch(() => null) : Promise.resolve(null),
    hasSec && plan.tickers.length ? raceAbort(getCompsFinancials(plan.tickers), signal).catch(() => []) : Promise.resolve([]),
  ]);
  return assemble(size, comps);
}

async function companyFlow(subject: string, hasCensus: boolean, hasSec: boolean, signal: AbortSignal): Promise<StructuredData> {
  if (!hasSec) return EMPTY();
  const { company } = await raceAbort(resolveCompany(subject), signal);
  if (!company) return EMPTY();
  const fin = await raceAbort(getCompanyFinancials(company.ticker || company.name), signal);
  if (!fin?.financials) return EMPTY();
  let size: SizeProfileResult | null = null;
  if (hasCensus && process.env.OPENROUTER_API_KEY) {
    try {
      const naics = await planCompanyIndustry(company.name, signal);
      if (naics) size = await raceAbort(getSizeProfile(naics), signal);
    } catch {
      /* industry context is optional */
    }
  }
  return assemble(size, [fin]);
}

function assemble(size: SizeProfileResult | null, comps: CompanyFinancialsResult[]): StructuredData {
  const sources: ResearchSource[] = [];
  if (size?.source) sources.push(size.source);
  for (const c of comps) if (c.source) sources.push(c.source);
  if (!sources.length) return EMPTY();
  return { sources, exhibits: buildExhibits(size, comps) };
}

export async function gatherStructuredData(opts: StructuredDataOptions): Promise<StructuredData> {
  try {
    const subject = (opts.subject || "").trim();
    if (!subject) return EMPTY();
    const hasCensus = Boolean(process.env.CENSUS_API_KEY);
    const hasSec = Boolean(process.env.SEC_USER_AGENT);
    if (!hasCensus && !hasSec) {
      warnOnce("CENSUS_API_KEY and SEC_USER_AGENT are not set; skipping structured data");
      return EMPTY();
    }
    if (opts.signal?.aborted) return EMPTY();

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), budgetMs());
    const onOuter = () => controller.abort();
    opts.signal?.addEventListener("abort", onOuter, { once: true });
    try {
      const run = opts.mode === "company" ? companyFlow : marketFlow;
      return await raceAbort(run(subject, hasCensus, hasSec, controller.signal), controller.signal);
    } finally {
      clearTimeout(timer);
      opts.signal?.removeEventListener("abort", onOuter);
    }
  } catch (err) {
    warnOnce("structured data unavailable", err);
    return EMPTY();
  }
}
