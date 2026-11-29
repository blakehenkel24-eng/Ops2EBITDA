/**
 * Census County Business Patterns (CBP) connector. Free; CENSUS_API_KEY is read from env
 * and is required by the data endpoints (metadata and the NAICS label file work without it).
 * CBP counts ESTABLISHMENTS (physical locations), not firms. Every failure returns null / [].
 */
import type { ResearchSource } from "../types";

const API = "https://api.census.gov/data";
const NAICS_LABEL_URL = (vintage: "2017" | "2022") =>
  `https://www2.census.gov/programs-surveys/cbp/technical-documentation/reference/naics-descriptions/naics${vintage}.txt`;
const FETCH_TIMEOUT_MS = 15_000;
const EARLIEST_YEAR = 2018;

export interface NaicsCandidate {
  code: string;
  label: string;
}

export interface SizeBandRow {
  code: string; // EMPSZES code, e.g. "210"
  label: string;
  establishments: number;
  employment: number | null;
  payroll: number | null; // USD thousands, as published
  sharePct: number; // share of all establishments
}

export interface SizeProfile {
  naics: string;
  naicsLabel: string | null;
  year: number;
  priorYear: number | null;
  totalEstablishments: number;
  totalEmployment: number | null;
  annualPayrollUsdThousands: number | null;
  bands: SizeBandRow[];
  shareUnder10Pct: number | null;
  shareUnder20Pct: number | null;
  priorEstablishments: number | null;
  establishmentChangePct: number | null;
}

export interface SizeProfileResult {
  profile: SizeProfile;
  source: ResearchSource;
  /** Rows for a size-band chart. */
  chartRows: { band: string; establishments: number; sharePct: number }[];
}

interface DatasetInfo {
  year: number;
  naicsVar: "NAICS2017" | "NAICS2022";
}

let labelCache: Map<"2017" | "2022", NaicsCandidate[]> = new Map();
let datasetCache: Map<number, DatasetInfo | null> = new Map();
let latestCache: DatasetInfo | null = null;

export function resetCensusCaches(): void {
  labelCache = new Map();
  datasetCache = new Map();
  latestCache = null;
}

async function getText(url: string): Promise<string | null> {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
    if (!res.ok) return null;
    return await res.text();
  } catch {
    return null;
  }
}

async function getJson(url: string): Promise<unknown | null> {
  const t = await getText(url);
  if (!t) return null;
  try {
    return JSON.parse(t);
  } catch {
    return null; // e.g. the HTML "missing key" page
  }
}

/** Metadata check: does the dataset exist for this year, and which NAICS variable does it use? */
async function datasetInfo(year: number): Promise<DatasetInfo | null> {
  if (datasetCache.has(year)) return datasetCache.get(year) ?? null;
  const json = (await getJson(`${API}/${year}/cbp/variables.json`)) as { variables?: Record<string, unknown> } | null;
  const vars = json?.variables;
  let info: DatasetInfo | null = null;
  if (vars) {
    if (vars.NAICS2022) info = { year, naicsVar: "NAICS2022" };
    else if (vars.NAICS2017) info = { year, naicsVar: "NAICS2017" };
  }
  datasetCache.set(year, info);
  return info;
}

async function latestDataset(): Promise<DatasetInfo | null> {
  if (latestCache) return latestCache;
  const start = new Date().getUTCFullYear();
  for (let y = start; y >= start - 4 && y >= EARLIEST_YEAR; y--) {
    const info = await datasetInfo(y);
    if (info) {
      latestCache = info;
      return info;
    }
  }
  return null;
}

function parseLabelFile(text: string): NaicsCandidate[] {
  const out: NaicsCandidate[] = [];
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(/^"([^"]*)","(.*)"\s*$/);
    if (!m) continue;
    const code = m[1].replace(/[^0-9]/g, "");
    if (code.length !== 4 && code.length !== 6) continue;
    if (!/^\d+$/.test(m[1].replace(/[\/-]/g, ""))) continue;
    out.push({ code, label: m[2].replace(/""/g, '"').trim() });
  }
  return out;
}

async function labels(vintage: "2017" | "2022"): Promise<NaicsCandidate[]> {
  const cached = labelCache.get(vintage);
  if (cached) return cached;
  const text = await getText(NAICS_LABEL_URL(vintage));
  const list = text ? parseLabelFile(text) : [];
  if (list.length) labelCache.set(vintage, list);
  return list;
}

const STOP = new Set(["and", "or", "of", "the", "for", "in", "services", "service"]);
const stem = (w: string) => w.replace(/(ies|es|s)$/, "");

/** Keyword search over the NAICS label list. Returns up to 10 four- or six-digit candidates. */
export async function findNaics(term: string): Promise<NaicsCandidate[]> {
  try {
    const q = (term || "").toLowerCase().trim();
    if (!q) return [];
    const ds = await latestDataset();
    const vintage = ds?.naicsVar === "NAICS2022" ? "2022" : "2017";
    const list = await labels(vintage);
    if (!list.length) return [];
    const tokens = q.split(/[^a-z0-9]+/).filter((t) => t && !STOP.has(t)).map(stem);
    if (!tokens.length) return [];
    const scored: { c: NaicsCandidate; s: number }[] = [];
    for (const c of list) {
      const l = c.label.toLowerCase();
      const words = l.split(/[^a-z0-9]+/).map(stem);
      const hits = tokens.filter((t) => words.some((w) => w === t || w.startsWith(t))).length;
      if (hits === 0 || hits < Math.ceil(tokens.length / 2)) continue;
      let s = hits / tokens.length;
      if (l.includes(q)) s += 0.5;
      s += c.code.length === 6 ? 0.05 : 0; // slight preference for the more specific code
      scored.push({ c, s });
    }
    scored.sort((a, b) => b.s - a.s || a.c.code.localeCompare(b.c.code));
    return scored.slice(0, 10).map((x) => x.c);
  } catch {
    return [];
  }
}

function withKey(url: string): string {
  const key = process.env.CENSUS_API_KEY;
  return key ? `${url}&key=${encodeURIComponent(key)}` : url;
}

type Row = Record<string, string>;

async function query(year: number, naicsVar: string, naics: string, vars: string[], extra = ""): Promise<Row[] | null> {
  const url = `${API}/${year}/cbp?get=${vars.join(",")}&for=us:*&${naicsVar}=${encodeURIComponent(naics)}${extra}`;
  const json = await getJson(withKey(url));
  if (!Array.isArray(json) || json.length < 2 || !Array.isArray(json[0])) return null;
  const head = json[0] as string[];
  return (json.slice(1) as string[][]).map((r) => Object.fromEntries(head.map((h, i) => [h, r[i]])));
}

const SIZE_VARS = ["ESTAB", "EMP", "PAYANN", "EMPSZES", "EMPSZES_LABEL"];
const num = (v: string | undefined): number | null => {
  if (v == null || v === "" || v === "N" || v === "D" || v === "S") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

/** Upper employee bound of a size class, from code (CBP 2xx codes) with label fallback. */
function upperBound(code: string, label: string): number | null {
  const byCode: Record<string, number> = { "210": 4, "220": 9, "230": 19, "241": 49, "242": 99, "251": 249, "252": 499, "254": 999 };
  if (byCode[code] != null) return byCode[code];
  const l = label.toLowerCase();
  if (/fewer than 5|less than 5|1 to 4/.test(l)) return 4;
  if (/\b5 to 9\b/.test(l)) return 9;
  if (/\b10 to 19\b/.test(l)) return 19;
  return null;
}

const pct1 = (n: number, d: number) => Math.round((n / d) * 1000) / 10;

export async function getSizeProfile(naics: string): Promise<SizeProfileResult | null> {
  try {
    const code = (naics || "").replace(/\D/g, "");
    if (code.length < 2 || code.length > 6) return null;
    const ds = await latestDataset();
    if (!ds) return null;
    const rows = await query(ds.year, ds.naicsVar, code, SIZE_VARS, "&LFO=001");
    if (!rows) return null;

    const totalRow = rows.find((r) => r.EMPSZES === "001");
    const totalEstab = num(totalRow?.ESTAB);
    if (!totalRow || !totalEstab) return null;

    const bands: SizeBandRow[] = rows
      .filter((r) => r.EMPSZES !== "001" && num(r.ESTAB) != null)
      .map((r) => ({
        code: r.EMPSZES,
        label: (r.EMPSZES_LABEL || r.EMPSZES).replace(/^Establishments with\s+/i, ""),
        establishments: num(r.ESTAB) as number,
        employment: num(r.EMP),
        payroll: num(r.PAYANN),
        sharePct: pct1(num(r.ESTAB) as number, totalEstab),
      }))
      .sort((a, b) => a.code.localeCompare(b.code));

    let u10 = 0;
    let u20 = 0;
    let known = false;
    for (const b of bands) {
      const ub = upperBound(b.code, b.label);
      if (ub == null) continue;
      known = true;
      if (ub <= 9) u10 += b.establishments;
      if (ub <= 19) u20 += b.establishments;
    }

    const priorYear = ds.year - 5;
    let priorEstab: number | null = null;
    let priorUsed: number | null = null;
    if (priorYear >= EARLIEST_YEAR) {
      const pinfo = await datasetInfo(priorYear);
      if (pinfo) {
        const prow = await query(priorYear, pinfo.naicsVar, code, ["ESTAB", "EMPSZES"], "&LFO=001&EMPSZES=001");
        priorEstab = num(prow?.[0]?.ESTAB);
        if (priorEstab) priorUsed = priorYear;
      }
    }

    const naicsLabel = (await findLabel(code, ds.naicsVar === "NAICS2022" ? "2022" : "2017")) ?? null;
    const profile: SizeProfile = {
      naics: code,
      naicsLabel,
      year: ds.year,
      priorYear: priorUsed,
      totalEstablishments: totalEstab,
      totalEmployment: num(totalRow.EMP),
      annualPayrollUsdThousands: num(totalRow.PAYANN),
      bands,
      shareUnder10Pct: known ? pct1(u10, totalEstab) : null,
      shareUnder20Pct: known ? pct1(u20, totalEstab) : null,
      priorEstablishments: priorEstab,
      establishmentChangePct: priorEstab ? pct1(totalEstab - priorEstab, priorEstab) : null,
    };
    return { profile, source: profileToSource(profile, ds.naicsVar), chartRows: bands.map((b) => ({ band: b.label, establishments: b.establishments, sharePct: b.sharePct })) };
  } catch {
    return null;
  }
}

async function findLabel(code: string, vintage: "2017" | "2022"): Promise<string | undefined> {
  const list = await labels(vintage);
  return list.find((c) => c.code === code)?.label;
}

const fmtN = (v: number | null) => (v == null ? "n/a" : v.toLocaleString("en-US"));
const fmtSigned = (v: number | null) => (v == null ? "n/a" : `${v >= 0 ? "+" : ""}${v.toFixed(1)}%`);

function profileToSource(p: SizeProfile, naicsVar: string): ResearchSource {
  const lines = [
    `US establishment size profile, NAICS ${p.naics}${p.naicsLabel ? ` (${p.naicsLabel})` : ""}, Census County Business Patterns ${p.year}`,
    `Total: ${fmtN(p.totalEstablishments)} establishments, ${fmtN(p.totalEmployment)} employees, annual payroll $${fmtN(p.annualPayrollUsdThousands)}K`,
    `Under 10 employees: ${p.shareUnder10Pct ?? "n/a"}% of establishments; under 20: ${p.shareUnder20Pct ?? "n/a"}%`,
    p.priorYear
      ? `Establishments vs ${p.priorYear}: ${fmtN(p.priorEstablishments)} -> ${fmtN(p.totalEstablishments)} (${fmtSigned(p.establishmentChangePct)})`
      : "Five-year establishment change: not available",
    "By employment size: " + p.bands.map((b) => `${b.label}: ${fmtN(b.establishments)} (${b.sharePct}%)`).join("; "),
    "Caveat: CBP counts establishments (single physical locations), not firms; a multi-site company is counted once per location, and small-firm share is therefore indicative only.",
  ];
  return {
    title: `Census CBP ${p.year}: NAICS ${p.naics} establishment size distribution`,
    url: `${API}/${p.year}/cbp?get=ESTAB,EMP,PAYANN,EMPSZES,EMPSZES_LABEL&for=us:*&${naicsVar}=${p.naics}&LFO=001`,
    type: "registry",
    signal: "census-cbp",
    snippet: lines.join("\n"),
    query: p.naics,
    rank: 0,
    score: 0.85,
  };
}
