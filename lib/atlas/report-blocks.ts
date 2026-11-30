/**
 * Typed fenced blocks that carry report structure (```kpis, ```bullbear, ```risks, ```bridge).
 * Markdown stays the carrier: each block is JSON in a fence, validated here, drawn by
 * components/ReportBlocks.tsx and flattened to tables for PDF/Word and plain-text copy.
 * Strings may hold inline [n] citations and **bold**.
 */

export type ReportBlockKind = "kpis" | "bullbear" | "risks" | "bridge";
export type Severity = "high" | "medium" | "low";

export interface KpiItem {
  label: string;
  value: string;
  note?: string;
  cite?: number[];
}
export interface BullBearData {
  rows: { bull: string; bear: string }[];
  swing: string;
}
export interface RiskItem {
  risk: string;
  severity: Severity;
  likelihood?: Severity;
  mitigant: string;
  cite?: number[];
}

export type BridgeUnit = "$M" | "pts" | "%";
export type BridgeBasis = "sourced" | "illustrative";
export interface BridgeStep {
  label: string;
  value: number;
  cite?: number[];
}
/** The EBITDA bridge that closes every report: entry EBITDA, value-creation levers, exit EBITDA. */
export interface BridgeData {
  unit: BridgeUnit;
  basis: BridgeBasis;
  start: BridgeStep;
  steps: BridgeStep[];
  /** Always start + sum(steps), recomputed on parse; the model's own end figure is ignored. */
  end: { label: string; value: number };
}

export type ReportBlock =
  | { kind: "kpis"; data: KpiItem[] }
  | { kind: "bullbear"; data: BullBearData }
  | { kind: "risks"; data: RiskItem[] }
  | { kind: "bridge"; data: BridgeData };

export type ReportBlockResult = ({ ok: true } & ReportBlock) | { ok: false; error: string };

const MAX_ITEMS = 12;

export const SEVERITY_LABEL: Record<Severity, string> = { high: "High", medium: "Medium", low: "Low" };

/** Block languages, matched against the fence info string (lower-cased). */
export function reportBlockKind(lang: string): ReportBlockKind | null {
  const l = lang.trim().toLowerCase();
  return l === "kpis" || l === "bullbear" || l === "risks" || l === "bridge" ? l : null;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function str(value: unknown): string | null {
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  if (typeof value !== "string") return null;
  const text = value.replace(/\s+/g, " ").trim();
  return text ? text : null;
}

function optStr(value: unknown): string | undefined {
  return str(value) ?? undefined;
}

function cites(value: unknown): number[] | undefined {
  const list = Array.isArray(value) ? value : typeof value === "number" ? [value] : [];
  const ranks = list
    .map((v) => (typeof v === "string" && /^\d+$/.test(v.trim()) ? Number(v) : v))
    .filter((v): v is number => typeof v === "number" && Number.isInteger(v) && v > 0);
  return ranks.length ? Array.from(new Set(ranks)) : undefined;
}

function severity(value: unknown): Severity | null {
  const v = typeof value === "string" ? value.trim().toLowerCase() : "";
  if (v === "high" || v === "critical" || v === "severe") return "high";
  if (v === "medium" || v === "med" || v === "moderate") return "medium";
  if (v === "low" || v === "minor") return "low";
  return null;
}

function parseJson(source: string): { ok: true; value: unknown } | { ok: false; error: string } {
  try {
    return { ok: true, value: JSON.parse(source.trim()) };
  } catch {
    return { ok: false, error: "The block is not valid JSON." };
  }
}

function listOf(value: unknown, key: string): unknown[] | null {
  if (Array.isArray(value)) return value;
  if (isObject(value) && Array.isArray(value[key])) return value[key] as unknown[];
  return null;
}

export function parseKpis(source: string): ReportBlockResult {
  const json = parseJson(source);
  if (!json.ok) return json;
  const list = listOf(json.value, "kpis");
  if (!list || list.length === 0) return { ok: false, error: "KPIs must be a non-empty array." };
  if (list.length > MAX_ITEMS) return { ok: false, error: "Too many KPIs." };
  const data: KpiItem[] = [];
  for (const item of list) {
    const label = isObject(item) ? str(item.label) : null;
    const value = isObject(item) ? str(item.value) : null;
    if (!isObject(item) || !label || !value) return { ok: false, error: "Each KPI needs a label and a value." };
    data.push({ label, value, note: optStr(item.note), cite: cites(item.cite) });
  }
  return { ok: true, kind: "kpis", data };
}

export function parseBullBear(source: string): ReportBlockResult {
  const json = parseJson(source);
  if (!json.ok) return json;
  if (!isObject(json.value)) return { ok: false, error: "Bull vs bear must be a JSON object." };
  const list = listOf(json.value, "rows");
  if (!list || list.length === 0) return { ok: false, error: "Bull vs bear needs at least one row." };
  if (list.length > MAX_ITEMS) return { ok: false, error: "Too many rows." };
  const rows: BullBearData["rows"] = [];
  for (const item of list) {
    const bull = isObject(item) ? str(item.bull) : null;
    const bear = isObject(item) ? str(item.bear) : null;
    if (!bull || !bear) return { ok: false, error: "Each row needs a bull and a bear point." };
    rows.push({ bull, bear });
  }
  return { ok: true, kind: "bullbear", data: { rows, swing: str(json.value.swing) ?? "" } };
}

export function parseRisks(source: string): ReportBlockResult {
  const json = parseJson(source);
  if (!json.ok) return json;
  const list = listOf(json.value, "risks");
  if (!list || list.length === 0) return { ok: false, error: "Risks must be a non-empty array." };
  if (list.length > MAX_ITEMS) return { ok: false, error: "Too many risks." };
  const data: RiskItem[] = [];
  for (const item of list) {
    const risk = isObject(item) ? str(item.risk) : null;
    const sev = isObject(item) ? severity(item.severity) : null;
    const mitigant = isObject(item) ? str(item.mitigant) : null;
    if (!isObject(item) || !risk || !sev || !mitigant) {
      return { ok: false, error: "Each risk needs a risk, a severity (high, medium, low) and a mitigant." };
    }
    data.push({
      risk,
      severity: sev,
      likelihood: item.likelihood === undefined ? undefined : severity(item.likelihood) ?? undefined,
      mitigant,
      cite: cites(item.cite),
    });
  }
  return { ok: true, kind: "risks", data };
}

const MAX_BRIDGE_STEPS = 8;

function finite(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  // Tolerate "12.5" and "+1,200" but not "$12M": the unit belongs in "unit".
  if (typeof value === "string" && /^\s*[+-]?[\d,]*\.?\d+\s*$/.test(value)) {
    const n = Number(value.replace(/[\s,+]/g, ""));
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

function bridgeUnit(value: unknown): BridgeUnit | null {
  const v = typeof value === "string" ? value.trim().toLowerCase().replace(/\s+/g, "") : "";
  if (["$m", "$mm", "usdm", "usdmm", "$millions"].includes(v)) return "$M";
  if (["pts", "pt", "pp", "points", "ppts"].includes(v)) return "pts";
  if (["%", "pct", "percent"].includes(v)) return "%";
  return null;
}

/** Sum without float noise (0.1 + 0.2 stays 0.3). */
function addValues(values: number[]): number {
  return Math.round(values.reduce((sum, v) => sum + v, 0) * 1e6) / 1e6;
}

export function parseBridge(source: string): ReportBlockResult {
  const json = parseJson(source);
  if (!json.ok) return json;
  const v = json.value;
  if (!isObject(v)) return { ok: false, error: "The bridge must be a JSON object." };
  const unit = bridgeUnit(v.unit);
  if (!unit) return { ok: false, error: 'The bridge unit must be "$M", "pts" or "%".' };
  const startValue = isObject(v.start) ? finite(v.start.value) : null;
  if (!isObject(v.start) || startValue === null) return { ok: false, error: "The bridge needs a numeric start value." };
  const list = listOf(v, "steps");
  if (!list || list.length === 0) return { ok: false, error: "The bridge needs at least one step." };
  if (list.length > MAX_BRIDGE_STEPS) return { ok: false, error: "Too many bridge steps." };
  const steps: BridgeStep[] = [];
  for (const item of list) {
    const label = isObject(item) ? str(item.label) : null;
    const value = isObject(item) ? finite(item.value) : null;
    if (!isObject(item) || !label || value === null) {
      return { ok: false, error: "Each bridge step needs a label and a numeric value." };
    }
    steps.push({ label, value, cite: cites(item.cite) });
  }
  const start: BridgeStep = { label: str(v.start.label) ?? "Entry EBITDA", value: startValue, cite: cites(v.start.cite) };
  // "Sourced" is a claim about receipts: it holds only when at least one figure carries one.
  const cited = Boolean(start.cite) || steps.some((s) => s.cite);
  const basis: BridgeBasis = str(v.basis)?.toLowerCase() === "sourced" && cited ? "sourced" : "illustrative";
  const endLabel = (isObject(v.end) ? str(v.end.label) : null) ?? "Exit EBITDA";
  const end = { label: endLabel, value: addValues([startValue, ...steps.map((s) => s.value)]) };
  return { ok: true, kind: "bridge", data: { unit, basis, start, steps, end } };
}

/** Running totals: after the start bar, then after each step. The last one is the end value. */
export function bridgeRunningTotals(data: BridgeData): number[] {
  const totals = [data.start.value];
  for (const step of data.steps) totals.push(addValues([totals[totals.length - 1], step.value]));
  return totals;
}

/** "$12.4M", "+1.5 pts", "-0.8%". Signed values carry an explicit plus; ASCII minus so PDF fonts draw it. */
export function formatBridgeValue(value: number, unit: BridgeUnit, signed = false): string {
  const abs = Math.abs(value);
  const digits = abs > 0 && abs < 1 ? 2 : 1;
  const num = abs.toLocaleString("en-US", { minimumFractionDigits: 0, maximumFractionDigits: digits });
  const sign = value < 0 ? "-" : signed && value > 0 ? "+" : "";
  if (unit === "$M") return `${sign}$${num}M`;
  if (unit === "%") return `${sign}${num}%`;
  return `${sign}${num} pts`;
}

export const BRIDGE_BASIS_LABEL: Record<BridgeBasis, string> = { sourced: "Sourced", illustrative: "Illustrative" };

export function parseReportBlock(kind: ReportBlockKind, source: string): ReportBlockResult {
  if (kind === "kpis") return parseKpis(source);
  if (kind === "bullbear") return parseBullBear(source);
  if (kind === "bridge") return parseBridge(source);
  return parseRisks(source);
}

/** Append [n][m] markers for a cite array to a string. */
export function withCites(text: string, cite?: number[]): string {
  // Models often cite inline and in `cite`; only append markers the text does not already carry.
  const missing = (cite ?? []).filter((n) => !text.includes(`[${n}]`));
  return missing.length ? `${text} ${missing.map((n) => `[${n}]`).join("")}` : text;
}

/** Rows to draw when a block does not validate but is still JSON of flat records. */
export function fallbackRows(source: string): Record<string, string>[] | null {
  const json = parseJson(source);
  if (!json.ok) return null;
  let list: unknown = json.value;
  if (isObject(list)) list = list.rows ?? list.risks ?? list.kpis ?? list.steps ?? Object.values(list).find(Array.isArray);
  if (!Array.isArray(list) || list.length === 0) return null;
  const rows: Record<string, string>[] = [];
  for (const item of list) {
    if (!isObject(item)) return null;
    const row: Record<string, string> = {};
    for (const [key, value] of Object.entries(item)) {
      if (typeof value === "string" || typeof value === "number") row[key] = String(value);
      else if (Array.isArray(value) && value.every((v) => typeof v === "number" || typeof v === "string")) row[key] = value.join(", ");
    }
    if (Object.keys(row).length === 0) return null;
    rows.push(row);
  }
  return rows;
}

function cell(text: string): string {
  return text.replace(/\s+/g, " ").replace(/\|/g, "/").trim();
}

function table(headers: string[], rows: string[][]): string {
  return [
    `| ${headers.map(cell).join(" | ")} |`,
    `| ${headers.map(() => "---").join(" | ")} |`,
    ...rows.map((row) => `| ${row.map(cell).join(" | ")} |`),
  ].join("\n");
}

/** Markdown for a validated block: the shape PDF, Word and copied text use. */
export function reportBlockToMarkdown(block: ReportBlock): string {
  if (block.kind === "kpis") {
    const rows = [block.data.map((k) => withCites(k.value, k.cite))];
    if (block.data.some((k) => k.note)) rows.push(block.data.map((k) => k.note ?? ""));
    return table(block.data.map((k) => k.label), rows);
  }
  if (block.kind === "bridge") {
    const { unit, basis, start, steps, end } = block.data;
    const totals = bridgeRunningTotals(block.data);
    const rows = [
      [withCites(start.label, start.cite), formatBridgeValue(start.value, unit), formatBridgeValue(start.value, unit)],
      ...steps.map((s, i) => [withCites(s.label, s.cite), formatBridgeValue(s.value, unit, true), formatBridgeValue(totals[i + 1], unit)]),
      [end.label, formatBridgeValue(end.value, unit), formatBridgeValue(end.value, unit)],
    ];
    const note =
      basis === "sourced"
        ? "*Basis: Sourced. Sized levers cite their receipts.*"
        : "*Basis: Illustrative. Levers are sized for scale, not from sourced figures.*";
    return `${table(["Lever", `Value (${unit})`, "Running total"], rows)}\n\n${note}`;
  }
  if (block.kind === "bullbear") {
    const out = table(["Bull case", "Bear case"], block.data.rows.map((r) => [r.bull, r.bear]));
    return block.data.swing ? `${out}\n\n> **Swing factor:** ${block.data.swing}` : out;
  }
  const hasLikelihood = block.data.some((r) => r.likelihood);
  const headers = hasLikelihood ? ["Risk", "Severity", "Likelihood", "Mitigant"] : ["Risk", "Severity", "Mitigant"];
  return table(
    headers,
    block.data.map((r) => {
      const lead = [withCites(r.risk, r.cite), SEVERITY_LABEL[r.severity]];
      if (hasLikelihood) lead.push(r.likelihood ? SEVERITY_LABEL[r.likelihood] : "");
      return [...lead, r.mitigant];
    })
  );
}

/** Markdown for a block that failed validation: a table when the JSON is flat records, else the text. */
function fallbackMarkdown(source: string): string {
  const rows = fallbackRows(source);
  if (rows) {
    const headers = Array.from(new Set(rows.flatMap((r) => Object.keys(r))));
    return table(headers, rows.map((r) => headers.map((h) => r[h] ?? "")));
  }
  return source.trim();
}

const REPORT_FENCE = /```(kpis|bullbear|risks|bridge)[^\n]*\n([\s\S]*?)```/gi;

/** Replace report blocks with tables, for outputs that cannot draw them (PDF/Word, copied text). */
export function replaceReportBlocksWithTables(markdown: string): string {
  return markdown.replace(REPORT_FENCE, (_match, lang: string, source: string) => {
    const kind = lang.toLowerCase() as ReportBlockKind;
    const parsed = parseReportBlock(kind, source);
    return parsed.ok ? reportBlockToMarkdown(parsed) : fallbackMarkdown(source);
  });
}
