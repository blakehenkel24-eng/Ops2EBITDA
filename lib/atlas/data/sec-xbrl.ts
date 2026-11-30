/**
 * SEC EDGAR XBRL connector (free, no key). Resolves a company name/ticker to a CIK
 * and returns up to five fiscal years of headline financials from the 10-K "company facts".
 * Every failure path returns null / empty; nothing here throws to callers.
 */
import type { ResearchSource } from "../types";

const TICKERS_URL = "https://www.sec.gov/files/company_tickers.json";
const FACTS_URL = (cik: string) => `https://data.sec.gov/api/xbrl/companyfacts/CIK${cik}.json`;
const FETCH_TIMEOUT_MS = 12_000;
const MIN_GAP_MS = 120; // SEC fair-access limit is 10 req/s; stay under it
const MAX_YEARS = 5;

export interface SecCompany {
  cik: string; // zero-padded to 10 digits
  ticker: string;
  name: string;
}

export interface FinancialYear {
  fiscalYear: number;
  periodEnd: string;
  revenue: number | null;
  grossProfit: number | null;
  operatingIncome: number | null;
  netIncome: number | null;
  depreciationAmortization: number | null;
  grossMarginPct: number | null;
  operatingMarginPct: number | null;
  /** Approximation: operating income + D&A. Not adjusted EBITDA. */
  ebitdaApprox: number | null;
}

export interface CompanyFinancials {
  company: SecCompany;
  years: FinancialYear[]; // ascending by fiscal year
  revenueCagrPct: number | null;
  revenueConcepts: string[];
  currency: "USD";
}

export interface CompanyFinancialsResult {
  /** Resolved company, or null when the name was ambiguous / unknown. */
  company: SecCompany | null;
  /** Populated when the name matched more than one registrant. Never auto-picked. */
  candidates: SecCompany[];
  financials: CompanyFinancials | null;
  source: ResearchSource | null;
}

type RawFact = { start?: string; end: string; val: number; form: string; fp?: string; filed?: string };

const REVENUE_CONCEPTS = ["Revenues", "RevenueFromContractWithCustomerExcludingAssessedTax", "SalesRevenueNet"];
const GROSS_CONCEPTS = ["GrossProfit"];
const OPINC_CONCEPTS = ["OperatingIncomeLoss"];
const NET_CONCEPTS = ["NetIncomeLoss", "ProfitLoss"];
const DA_CONCEPTS = [
  "DepreciationDepletionAndAmortization",
  "DepreciationAndAmortization",
  "DepreciationAmortizationAndAccretionNet",
  "DepreciationNonproduction",
];

let tickersCache: SecCompany[] | null = null;
let lastRequestAt = 0;
let queue: Promise<void> = Promise.resolve();

export function resetSecCaches(): void {
  tickersCache = null;
  lastRequestAt = 0;
  queue = Promise.resolve();
}

function secHeaders(): Record<string, string> {
  return { "User-Agent": process.env.SEC_USER_AGENT || "AtlasIQ/1.0 research", Accept: "application/json" };
}

/** Serialises SEC requests with a minimum gap so concurrent callers respect 10 req/s. */
function throttle(): Promise<void> {
  const next = queue.then(async () => {
    const wait = lastRequestAt + MIN_GAP_MS - Date.now();
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    lastRequestAt = Date.now();
  });
  queue = next.catch(() => undefined);
  return next;
}

async function secJson(url: string): Promise<unknown | null> {
  try {
    await throttle();
    const res = await fetch(url, { headers: secHeaders(), signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

const padCik = (n: number | string) => String(n).replace(/\D/g, "").padStart(10, "0");

const SUFFIX = /\b(incorporated|inc|corporation|corp|company|co|ltd|limited|llc|lp|plc|holdings?|group|the|de|nv|sa)\b/g;
function norm(s: string): string {
  return s.toLowerCase().replace(/&/g, " and ").replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();
}
function normCore(s: string): string {
  return norm(s).replace(SUFFIX, " ").replace(/\s+/g, " ").trim();
}

async function loadTickers(): Promise<SecCompany[]> {
  if (tickersCache) return tickersCache;
  const raw = await secJson(TICKERS_URL);
  if (!raw || typeof raw !== "object") return [];
  const out: SecCompany[] = [];
  for (const v of Object.values(raw as Record<string, { cik_str?: number; ticker?: string; title?: string }>)) {
    if (v && v.cik_str != null && v.title) out.push({ cik: padCik(v.cik_str), ticker: v.ticker ?? "", name: v.title });
  }
  if (out.length) tickersCache = out;
  return out;
}

function dedupeByCik(list: SecCompany[]): SecCompany[] {
  const seen = new Map<string, SecCompany>();
  for (const c of list) if (!seen.has(c.cik)) seen.set(c.cik, c);
  return [...seen.values()];
}

export interface ResolveResult {
  company: SecCompany | null;
  candidates: SecCompany[];
}

/** Resolve a name or ticker. Returns a company only on an unambiguous match. */
export async function resolveCompany(nameOrTicker: string): Promise<ResolveResult> {
  const input = (nameOrTicker || "").trim();
  if (!input) return { company: null, candidates: [] };
  const all = await loadTickers();
  if (!all.length) return { company: null, candidates: [] };

  if (!/\s/.test(input) && input.length <= 6) {
    const t = all.filter((c) => c.ticker.toLowerCase() === input.toLowerCase());
    const uniq = dedupeByCik(t);
    if (uniq.length === 1) return { company: uniq[0], candidates: [] };
  }

  const n = norm(input);
  const core = normCore(input);
  const exact = dedupeByCik(all.filter((c) => norm(c.name) === n));
  if (exact.length === 1) return { company: exact[0], candidates: [] };
  if (exact.length > 1) return { company: null, candidates: exact.slice(0, 8) };

  const tokens = (core || n).split(" ").filter(Boolean);
  if (!tokens.length) return { company: null, candidates: [] };
  const partial = dedupeByCik(
    all.filter((c) => {
      const nm = ` ${norm(c.name)} `;
      return tokens.every((t) => nm.includes(` ${t} `) || nm.includes(` ${t}`));
    }),
  );
  if (partial.length === 1) return { company: partial[0], candidates: [] };
  return { company: null, candidates: partial.slice(0, 8) };
}

function daysBetween(a: string, b: string): number {
  return (Date.parse(b) - Date.parse(a)) / 86_400_000;
}

/** Annual (duration ~1y) 10-K values keyed by period end; latest filing wins. */
function annualSeries(usGaap: Record<string, { units?: Record<string, RawFact[]> }>, concepts: string[]): Map<string, number> {
  const out = new Map<string, number>();
  const filedAt = new Map<string, string>();
  for (const concept of concepts) {
    const facts = usGaap[concept]?.units?.USD;
    if (!Array.isArray(facts)) continue;
    for (const f of facts) {
      if (f.form !== "10-K" || f.fp !== "FY" || !f.start || typeof f.val !== "number") continue;
      const span = daysBetween(f.start, f.end);
      if (span < 340 || span > 390) continue;
      if (out.has(f.end) && (filedAt.get(f.end) ?? "") >= (f.filed ?? "")) continue;
      out.set(f.end, f.val);
      filedAt.set(f.end, f.filed ?? "");
    }
  }
  return out;
}

/** Merge several concepts: for each period end, the first concept (in priority order) with a value wins. */
function mergedSeries(usGaap: Record<string, { units?: Record<string, RawFact[]> }>, concepts: string[]) {
  const merged = new Map<string, number>();
  const used = new Set<string>();
  for (const c of concepts) {
    const s = annualSeries(usGaap, [c]);
    for (const [end, v] of s) {
      if (!merged.has(end)) {
        merged.set(end, v);
        used.add(c);
      }
    }
  }
  return { merged, used };
}

function fiscalYearOf(periodEnd: string): number {
  const d = new Date(periodEnd);
  // Retail-style year ends in Jan/Feb belong to the prior fiscal year.
  return d.getUTCMonth() <= 1 ? d.getUTCFullYear() - 1 : d.getUTCFullYear();
}

const pct = (num: number | null, den: number | null) =>
  num != null && den != null && den !== 0 ? Math.round((num / den) * 1000) / 10 : null;

export function buildFinancials(company: SecCompany, facts: unknown): CompanyFinancials | null {
  const usGaap = (facts as { facts?: { "us-gaap"?: Record<string, { units?: Record<string, RawFact[]> }> } })?.facts?.["us-gaap"];
  if (!usGaap) return null;
  const rev = mergedSeries(usGaap, REVENUE_CONCEPTS);
  if (!rev.merged.size) return null;
  const gp = mergedSeries(usGaap, GROSS_CONCEPTS).merged;
  const oi = mergedSeries(usGaap, OPINC_CONCEPTS).merged;
  const ni = mergedSeries(usGaap, NET_CONCEPTS).merged;
  const da = mergedSeries(usGaap, DA_CONCEPTS).merged;

  const ends = [...rev.merged.keys()].sort().slice(-MAX_YEARS);
  const years: FinancialYear[] = ends.map((end) => {
    const revenue = rev.merged.get(end) ?? null;
    const grossProfit = gp.get(end) ?? null;
    const operatingIncome = oi.get(end) ?? null;
    const d = da.get(end) ?? null;
    return {
      fiscalYear: fiscalYearOf(end),
      periodEnd: end,
      revenue,
      grossProfit,
      operatingIncome,
      netIncome: ni.get(end) ?? null,
      depreciationAmortization: d,
      grossMarginPct: pct(grossProfit, revenue),
      operatingMarginPct: pct(operatingIncome, revenue),
      ebitdaApprox: operatingIncome != null && d != null ? operatingIncome + d : null,
    };
  });

  let cagr: number | null = null;
  const first = years[0];
  const last = years[years.length - 1];
  if (years.length >= 2 && first.revenue && last.revenue && first.revenue > 0 && last.revenue > 0) {
    const n = last.fiscalYear - first.fiscalYear;
    if (n > 0) cagr = Math.round((Math.pow(last.revenue / first.revenue, 1 / n) - 1) * 1000) / 10;
  }
  return { company, years, revenueCagrPct: cagr, revenueConcepts: [...rev.used], currency: "USD" };
}

const fmtM = (v: number | null) =>
  v == null ? "n/a" : `${v < 0 ? "-" : ""}$${(Math.abs(v) / 1e6).toLocaleString("en-US", { maximumFractionDigits: 0 })}M`;
const fmtP = (v: number | null) => (v == null ? "n/a" : `${v.toFixed(1)}%`);

export function financialsToSource(f: CompanyFinancials, query = ""): ResearchSource {
  const lines = f.years.map(
    (y) =>
      `FY${y.fiscalYear} (end ${y.periodEnd}): Revenue ${fmtM(y.revenue)}; Gross profit ${fmtM(y.grossProfit)} (${fmtP(y.grossMarginPct)}); ` +
      `Operating income ${fmtM(y.operatingIncome)} (${fmtP(y.operatingMarginPct)}); Net income ${fmtM(y.netIncome)}; ` +
      `D&A ${fmtM(y.depreciationAmortization)}; EBITDA (approx.) ${fmtM(y.ebitdaApprox)}`,
  );
  const snippet = [
    `${f.company.name}${f.company.ticker ? ` (${f.company.ticker})` : ""} - SEC XBRL 10-K data, USD`,
    ...lines,
    `Revenue CAGR: ${fmtP(f.revenueCagrPct)}`,
    "Note: EBITDA (approx.) = operating income + D&A as reported; it is not adjusted EBITDA.",
  ].join("\n");
  return {
    title: `${f.company.name} - SEC XBRL financials (10-K)`,
    url: `https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&CIK=${f.company.cik}&type=10-K&dateb=&owner=include&count=40`,
    type: "registry",
    signal: "sec-xbrl",
    snippet,
    query,
    rank: 0,
    score: 0.9,
  };
}

export async function getCompanyFinancials(nameOrTicker: string): Promise<CompanyFinancialsResult | null> {
  try {
    const { company, candidates } = await resolveCompany(nameOrTicker);
    if (!company) {
      return candidates.length ? { company: null, candidates, financials: null, source: null } : null;
    }
    const facts = await secJson(FACTS_URL(company.cik));
    const financials = facts ? buildFinancials(company, facts) : null;
    if (!financials) return null;
    return { company, candidates: [], financials, source: financialsToSource(financials, nameOrTicker) };
  } catch {
    return null;
  }
}

/** Sequentially fetches comps (the throttle keeps this under SEC limits). Failed names are omitted. */
export async function getCompsFinancials(names: string[]): Promise<CompanyFinancialsResult[]> {
  const out: CompanyFinancialsResult[] = [];
  for (const n of names ?? []) {
    const r = await getCompanyFinancials(n);
    if (r) out.push(r);
  }
  return out;
}
