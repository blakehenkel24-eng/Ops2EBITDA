/**
 * Pure view helpers for Bridge answers and reports: the message contract types, report
 * outline extraction, per-section evidence strength, citation card data, the sources panel
 * grouping, follow-up chip selection and the meta lines. No React, so vitest covers them.
 */
import { RECEIPT, receiptCount } from "../brand";
import { sourceDate, sourceDomain } from "./cited-sources";
import type { ResearchSource } from "./types";

// ── Message contract (re-exported by components/AtlasChatMessage.tsx) ──────

/** Something the user can do next from an answer: run a power command or send a follow-up. */
export type AnswerAction =
  | { type: "command"; command: string }
  | { type: "ask"; text: string };

/** Muted meta line above a chat answer. */
export interface AnswerMeta {
  durationMs?: number;
  usedLibrary?: boolean;
  sourceCount?: number;
  factCount?: number;
  createdAt?: number;
  model?: string;
}

/** Cover data for a finished report. */
export interface ReportMeta {
  subject: string;
  mode: "market" | "company";
  createdAt: number;
  durationMs?: number;
  sourceCount?: number;
  factCount?: number;
  gapsFilled?: number;
}

export interface AnswerFeedback {
  verdict: "up" | "down";
  reasons: string[];
  note?: string;
}

/** A source with the optional fields research runs add (ledger quote, date, domain). */
export type CitableSource = ResearchSource & { quote?: string; date?: string; domain?: string };

// ── Formatting ─────────────────────────────────────────────────────────────

export function formatDuration(ms: number): string {
  const seconds = Math.max(1, Math.round(ms / 1000));
  if (seconds < 60) return `${seconds}s`;
  return `${Math.max(1, Math.round(seconds / 60))} min`;
}

const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;

/** "Answered in 18s · operating library · 3 sources" (parts that are unknown are left out). */
export function formatAnswerMeta(meta: AnswerMeta | undefined, fallbackSourceCount = 0): string {
  const parts: string[] = [];
  if (meta?.durationMs && meta.durationMs > 0) parts.push(`Answered in ${formatDuration(meta.durationMs)}`);
  if (meta?.usedLibrary) parts.push("operating library");
  const sources = meta?.sourceCount ?? fallbackSourceCount;
  if (sources > 0) parts.push(plural(sources, "source"));
  if (meta?.factCount && meta.factCount > 0) parts.push(plural(meta.factCount, "verified fact"));
  return parts.join(" · ");
}

/**
 * "223 receipts · 52 sources · 4 min". Receipts are the verified facts; a report without a fact
 * count falls back to its source count, and then the sources are not listed twice.
 */
export function formatReportStats(meta: Pick<ReportMeta, "sourceCount" | "factCount" | "durationMs">): string {
  const parts: string[] = [];
  const receipts = meta.factCount ?? meta.sourceCount ?? 0;
  if (receipts > 0) parts.push(receiptCount(receipts));
  if (meta.factCount !== undefined && meta.sourceCount && meta.sourceCount > 0) parts.push(plural(meta.sourceCount, "source"));
  if (meta.durationMs && meta.durationMs > 0) parts.push(formatDuration(meta.durationMs));
  return parts.join(" · ");
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "28 Nov 2026" from epoch ms (UTC, so server and client agree). */
export function formatReportDate(ms: number): string {
  const d = new Date(ms);
  if (Number.isNaN(d.getTime())) return "";
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

/** "12 Mar 2025" or "Mar 2025" from "YYYY-MM-DD" / "YYYY-MM". */
export function formatSourceDate(date: string | undefined): string | undefined {
  const m = date?.match(/^(\d{4})-(\d{2})(?:-(\d{2}))?$/);
  if (!m) return undefined;
  const month = MONTHS[Number(m[2]) - 1];
  if (!month) return undefined;
  return m[3] ? `${Number(m[3])} ${month} ${m[1]}` : `${month} ${m[1]}`;
}

// ── Typography ─────────────────────────────────────────────────────────────

/**
 * A bold run that is a figure ("$1.3B", "80-85%", "10-15x EBITDA", "~$217 million"): starts with
 * a number (after an optional sign, approx mark or currency) and stays short.
 */
export function isFigure(text: string): boolean {
  const t = text.trim();
  if (!t || t.length > 40) return false;
  if (!/^[~≈<>+\-−±]?\s*(?:US)?[$€£¥]?\s*\d/.test(t)) return false;
  return t.split(/\s+/).length <= 4;
}

// ── Citations ──────────────────────────────────────────────────────────────

const CITE_PATTERN = /\[(\d+(?:\s*[,;]\s*\d+)*)\]/g;

/** Every [n] / [n, m] citation rank in order of appearance (repeats kept). */
export function citationMarkers(text: string): number[] {
  const out: number[] = [];
  for (const match of text.matchAll(CITE_PATTERN)) {
    for (const n of match[1].split(/\s*[,;]\s*/)) out.push(Number(n));
  }
  return out;
}

export type SourceKind = "sec" | "census" | "registry" | "web";
export type SourceTypeLabel = "SEC filing" | "Census" | "Registry" | "Web";

const KIND_LABEL: Record<SourceKind, SourceTypeLabel> = {
  sec: "SEC filing",
  census: "Census",
  registry: "Registry",
  web: "Web",
};
const KIND_ORDER: SourceKind[] = ["sec", "census", "registry", "web"];

export function sourceKind(source: Pick<ResearchSource, "type" | "signal" | "url" | "title">): SourceKind {
  const signal = (source.signal ?? "").toLowerCase();
  const url = (source.url ?? "").toLowerCase();
  if (signal.startsWith("sec") || url.includes("sec.gov") || source.title.startsWith("[SEC]")) return "sec";
  if (signal.startsWith("census") || url.includes("census.gov")) return "census";
  if (source.type === "registry") return "registry";
  return "web";
}

export function sourceTypeLabel(source: Pick<ResearchSource, "type" | "signal" | "url" | "title">): SourceTypeLabel {
  return KIND_LABEL[sourceKind(source)];
}

/** Display title without the "[SEC] " tag the type label already says. */
export function cleanSourceTitle(title: string): string {
  return title.replace(/^\[(?:SEC|Census)\]\s*/i, "").trim() || title;
}

export interface CitationCardData {
  rank: number;
  title: string;
  url: string;
  domain?: string;
  date?: string;
  typeLabel: SourceTypeLabel;
  quote?: string;
  /** "verified": a grounded ledger quote. "excerpt": the search snippet, not checked against the claim. */
  quoteKind?: "verified" | "excerpt";
}

const EXCERPT_MAX_CHARS = 220;
const SNIPPET_MAX_CHARS = 600;

/** Header of a citation card: "Receipt · verified quote" when the fact check matched the quote. */
export function receiptHeading(kind: CitationCardData["quoteKind"]): string {
  if (kind === "verified") return `${RECEIPT.label} · verified quote`;
  if (kind === "excerpt") return `${RECEIPT.label} · search excerpt, not verified`;
  return RECEIPT.label;
}

export function citationCardData(source: CitableSource): CitationCardData {
  const card: CitationCardData = {
    rank: source.rank,
    title: cleanSourceTitle(source.title),
    url: source.url,
    domain: source.domain ?? sourceDomain(source.url),
    date: formatSourceDate(source.date ?? sourceDate(source)),
    typeLabel: sourceTypeLabel(source),
  };
  if (source.quote?.trim()) {
    card.quote = source.quote.trim();
    card.quoteKind = "verified";
  } else if (source.snippet && source.snippet.length <= SNIPPET_MAX_CHARS) {
    const text = source.snippet.replace(/\s+/g, " ").trim();
    if (text.length >= 40) {
      card.quote = text.length > EXCERPT_MAX_CHARS ? `${text.slice(0, EXCERPT_MAX_CHARS).replace(/\s+\S*$/, "")}…` : text;
      card.quoteKind = "excerpt";
    }
  }
  return card;
}

// ── Report structure ───────────────────────────────────────────────────────

export interface ReportSection {
  id: string;
  title: string;
  /** 1-based position among the report's sections. */
  number: number;
  /** Markdown under the heading, without the heading line. */
  body: string;
}

export interface ParsedReport {
  title: string | null;
  /** Markdown before the first section, minus the title line. */
  preamble: string;
  sections: ReportSection[];
}

export function slugify(text: string): string {
  return (
    text
      .toLowerCase()
      .replace(/\[\d+(?:\s*[,;]\s*\d+)*\]/g, "")
      .replace(/[*_`]/g, "")
      .replace(/&/g, " and ")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60)
      .replace(/-+$/, "") || "section"
  );
}

/** Split a memo on its "## " headings (fenced blocks are never split). Ids are stable and unique. */
export function parseReport(markdown: string): ParsedReport {
  const lines = markdown.split("\n");
  let title: string | null = null;
  const preamble: string[] = [];
  const sections: { title: string; lines: string[] }[] = [];
  let inFence = false;

  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed.startsWith("```")) inFence = !inFence;
    if (!inFence && trimmed.startsWith("## ")) {
      sections.push({ title: trimmed.slice(3).trim(), lines: [] });
      continue;
    }
    if (!inFence && title === null && sections.length === 0 && /^# /.test(trimmed)) {
      title = trimmed.slice(2).trim();
      continue;
    }
    (sections.length ? sections[sections.length - 1].lines : preamble).push(line);
  }

  const seen = new Map<string, number>();
  return {
    title,
    preamble: preamble.join("\n").trim(),
    sections: sections.map((s, i) => {
      const base = slugify(s.title);
      const count = (seen.get(base) ?? 0) + 1;
      seen.set(base, count);
      return { id: count === 1 ? base : `${base}-${count}`, title: s.title, number: i + 1, body: s.lines.join("\n").trim() };
    }),
  };
}

/**
 * Drop the "**Section Title:**" lead the writer puts on each section's opening blockquote; the
 * numbered heading right above already says it.
 */
export function stripSectionLead(body: string, title: string): string {
  const escaped = title.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return body.replace(new RegExp(`^(>\\s*)\\*\\*${escaped}:?\\*\\*:?\\s*`, "i"), "$1");
}

/**
 * A research memo rather than a chat answer: the writer's "# … Research Memo" title (present from
 * the first streamed draft, so the layout does not switch mid-run), or a titled doc with 4+ sections.
 */
export function looksLikeReport(markdown: string): boolean {
  const { title, sections } = parseReport(markdown);
  if (!title) return false;
  return /research memo$/i.test(title) || sections.length >= 4;
}

export interface ReportCover {
  /** The Executive Read verdict line, without its "Executive Read:" lead. */
  verdict: string | null;
  /** The ```kpis block body, if the Executive Read has one. */
  kpis: string | null;
  /** The Executive Read with the verdict and KPI block lifted out. */
  rest: string;
}

/** Lift the verdict blockquote and KPI strip out of the Executive Read for the cover. */
export function extractCover(executiveBody: string): ReportCover {
  const lines = executiveBody.split("\n");
  let verdict: string | null = null;
  let kpis: string | null = null;
  const rest: string[] = [];

  for (let i = 0; i < lines.length; i++) {
    const trimmed = lines[i].trim();
    if (verdict === null && trimmed.startsWith(">")) {
      const quote: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith(">")) {
        quote.push(lines[i].trim().replace(/^>\s?/, ""));
        i++;
      }
      i--;
      verdict = quote.join(" ").replace(/^\*\*[^*]*?(?:Executive Read|Verdict)[^*]*?:?\*\*:?\s*/i, "").trim() || null;
      continue;
    }
    if (kpis === null && /^```\s*kpis\s*$/i.test(trimmed)) {
      const body: string[] = [];
      let closed = false;
      for (i += 1; i < lines.length; i++) {
        if (lines[i].trim() === "```") {
          closed = true;
          break;
        }
        body.push(lines[i]);
      }
      if (closed) {
        kpis = body.join("\n");
        continue;
      }
      // An unclosed block stays in the body so the streaming placeholder still shows.
      rest.push(lines.slice(lines.length - body.length - 1).join("\n"));
      break;
    }
    rest.push(lines[i]);
  }
  return { verdict, kpis, rest: rest.join("\n").trim() };
}

// ── Evidence strength ──────────────────────────────────────────────────────

export type EvidenceLevel = "strong" | "moderate" | "thin";

export interface EvidenceStrength {
  level: EvidenceLevel;
  distinct: number;
  citations: number;
  /** Distinct cited sources that are filings or government data (not web pages). */
  primary: number;
  reason: string;
}

const STRONG_DISTINCT = 8;
const STRONG_WITH_PRIMARY = 5;
const MODERATE_DISTINCT = 4;

/** Sections that are judgment or housekeeping by design; uncited, they get no marker. */
const JUDGMENT_ONLY = new Set(["diligence agenda", "what would change our mind", "source notes"]);

export function evidenceStrength(
  sectionTitle: string,
  body: string,
  sources: Pick<ResearchSource, "rank" | "type" | "signal" | "url" | "title">[]
): EvidenceStrength | null {
  const title = sectionTitle.trim().toLowerCase();
  if (title === "source notes") return null;
  const byRank = new Map(sources.map((s) => [s.rank, s]));
  const markers = citationMarkers(body).filter((rank) => byRank.has(rank));
  const distinctRanks = [...new Set(markers)];
  if (markers.length === 0 && JUDGMENT_ONLY.has(title)) return null;

  const primary = distinctRanks.filter((rank) => sourceKind(byRank.get(rank)!) !== "web").length;
  const distinct = distinctRanks.length;
  const citations = markers.length;
  const primaryNote = primary > 0 ? `, ${plural(primary, "filing or government dataset", "filings or government datasets")}` : ", all web";

  // Calibrated on live memos, where sections cite 5 to 15 distinct sources: "strong" has to be earned.
  if (distinct >= STRONG_DISTINCT || (distinct >= STRONG_WITH_PRIMARY && primary >= 1)) {
    return { level: "strong", distinct, citations, primary, reason: `Strong evidence: ${plural(distinct, "distinct source")}${primaryNote}.` };
  }
  if (distinct >= MODERATE_DISTINCT) {
    return {
      level: "moderate",
      distinct,
      citations,
      primary,
      reason: `Moderate evidence: ${plural(distinct, "distinct source")}${primaryNote}. Cross-check the key figures.`,
    };
  }
  return {
    level: "thin",
    distinct,
    citations,
    primary,
    reason:
      distinct === 0
        ? "Thin evidence: no citations in this section. Read it as judgment, not sourced fact."
        : `Thin evidence: ${distinct === 1 ? "one source" : `only ${distinct} sources`}. Treat these figures as leads to verify.`,
  };
}

// ── Sources panel ──────────────────────────────────────────────────────────

export interface SourceGroupItem {
  source: CitableSource;
  /** Titles of the sections that cite this source, in report order. */
  sections: string[];
}

export interface SourceGroup {
  label: SourceTypeLabel;
  items: SourceGroupItem[];
}

/** Sources grouped by type (SEC, Census, Registry, Web), cited sources first within each group. */
export function groupSources(sources: CitableSource[], sections: Pick<ReportSection, "title" | "body">[]): SourceGroup[] {
  const citing = new Map<number, string[]>();
  for (const section of sections) {
    for (const rank of new Set(citationMarkers(section.body))) {
      const list = citing.get(rank) ?? [];
      list.push(section.title);
      citing.set(rank, list);
    }
  }
  const groups = new Map<SourceKind, SourceGroupItem[]>();
  for (const source of sources) {
    if (source.type === "placeholder") continue;
    const kind = sourceKind(source);
    const items = groups.get(kind) ?? [];
    items.push({ source, sections: citing.get(source.rank) ?? [] });
    groups.set(kind, items);
  }
  return KIND_ORDER.filter((kind) => groups.has(kind)).map((kind) => ({
    label: KIND_LABEL[kind],
    items: groups
      .get(kind)!
      .sort((a, b) => Number(b.sections.length > 0) - Number(a.sections.length > 0) || a.source.rank - b.source.rank),
  }));
}

// ── Next steps ─────────────────────────────────────────────────────────────

export interface FollowUpChip {
  label: string;
  action: AnswerAction;
}

interface Candidate {
  command: string;
  label: string;
  pattern: RegExp;
}

/** Power commands offered as chips, in tie-break order. Patterns match what the answer is about. */
const FOLLOW_UPS: Candidate[] = [
  { command: "challenge", label: "Challenge this thesis", pattern: /\b(thesis|verdict|attractive|recommend|pursue|upside|bull|conviction|compelling)\w*/gi },
  { command: "questions", label: "Build management questions", pattern: /\b(management|customer|retention|churn|pricing|operations?|kpis?|technician|route density|labou?r)\w*/gi },
  { command: "comps", label: "Find public comps", pattern: /\b(multiples?|valuation|ebitda|comps?|peers?|public|trading|competitors?|ev\/)\w*/gi },
  { command: "redflags", label: "Pull the red flags", pattern: /\b(risks?|concerns?|leverage|debt|regulat\w*|concentration|declin\w*|headwinds?|downside)\b/gi },
  { command: "platform", label: "Map add-on angles", pattern: /\b(roll-?up|add-?ons?|fragment\w*|buy-and-build|consolidat\w*|platform)\b/gi },
  { command: "diligence", label: "Build a diligence agenda", pattern: /\b(diligence|verify|confirm|data room|quality of earnings|qoe)\b/gi },
  { command: "email", label: "Draft an IC email", pattern: /\b(ic|investment committee|partners?|deal team)\b/gi },
];

/** Three follow-up chips chosen by what the answer talks about. No model call. */
export function selectFollowUps(content: string, count = 3): FollowUpChip[] {
  const text = content.replace(/```[\s\S]*?```/g, " ");
  return FOLLOW_UPS.map((c, order) => ({ c, order, score: text.match(c.pattern)?.length ?? 0 }))
    .sort((a, b) => b.score - a.score || a.order - b.order)
    .slice(0, count)
    .map(({ c }) => ({ label: c.label, action: { type: "command", command: c.command } }));
}

/** The fixed next-step bar under a finished report. */
export const REPORT_NEXT_STEPS: FollowUpChip[] = [
  { label: "Export PDF", action: { type: "command", command: "pdf" } },
  { label: "Export Word", action: { type: "command", command: "word" } },
  { label: "Challenge the thesis", action: { type: "command", command: "challenge" } },
  { label: "Management questions", action: { type: "command", command: "questions" } },
  { label: "Compare to a peer", action: { type: "command", command: "comps" } },
];

// ── Streaming placeholders ─────────────────────────────────────────────────

const ITEM_KEY: Record<"kpis" | "bullbear" | "risks", RegExp> = {
  kpis: /"label"\s*:/g,
  bullbear: /"bull"\s*:/g,
  risks: /"risk"\s*:/g,
};
const MIN_ITEMS = { kpis: 4, bullbear: 3, risks: 4 } as const;

/** How many skeleton tiles or rows a pending report block draws, from the items streamed so far. */
export function pendingItemCount(kind: "kpis" | "bullbear" | "risks", partial = ""): number {
  return Math.min(12, Math.max(MIN_ITEMS[kind], partial.match(ITEM_KEY[kind])?.length ?? 0));
}

// ── Feedback ───────────────────────────────────────────────────────────────

export const FEEDBACK_REASONS = [
  { id: "wrong_number", label: "Wrong number" },
  { id: "weak_source", label: "Weak source" },
  { id: "too_long", label: "Too long" },
  { id: "missed_section", label: "Missed a section" },
  { id: "other", label: "Other" },
] as const;

export type FeedbackReason = (typeof FEEDBACK_REASONS)[number]["id"];
export const FEEDBACK_REASON_IDS: readonly string[] = FEEDBACK_REASONS.map((r) => r.id);
