/**
 * Cited sources as the reader sees them: each ranked source plus the best grounded quote the
 * fact ledger holds for it, a display domain, and a publication date when one can be read off
 * the title or URL. Pure, so the workflow step and the tests share it.
 */
import type { EvidenceFact } from "./evidence";
import type { CitedSource } from "./research-run";
import type { ResearchSource } from "./types";

const QUOTE_MAX_CHARS = 280;
const QUOTE_IDEAL_CHARS = 160;

/** Host without "www.", or undefined for an empty or malformed URL. */
export function sourceDomain(url: string | undefined): string | undefined {
  if (!url) return undefined;
  try {
    const host = new URL(url).hostname.replace(/^www\./, "");
    return host || undefined;
  } catch {
    return undefined;
  }
}

/**
 * A publication date read off the title ("10-K (2024-02-15)") or the URL path
 * ("/2025/03/12/..." or "/2025/03/"). Returns "YYYY-MM-DD" or "YYYY-MM"; undefined when unsure.
 */
export function sourceDate(source: Pick<ResearchSource, "title" | "url">): string | undefined {
  const inTitle = source.title.match(/\((\d{4}-\d{2}-\d{2})\)/);
  if (inTitle && validYear(inTitle[1])) return inTitle[1];
  const path = (() => {
    try {
      return new URL(source.url).pathname;
    } catch {
      return "";
    }
  })();
  const iso = path.match(/(?:^|\/)((?:19|20)\d{2})-(\d{2})-(\d{2})(?:\/|$|[^\d])/);
  if (iso && validMonth(iso[2])) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const ymd = path.match(/\/((?:19|20)\d{2})\/(\d{1,2})(?:\/(\d{1,2}))?\//);
  if (ymd && validMonth(ymd[2])) {
    const month = ymd[2].padStart(2, "0");
    return ymd[3] ? `${ymd[1]}-${month}-${ymd[3].padStart(2, "0")}` : `${ymd[1]}-${month}`;
  }
  return undefined;
}

function validYear(date: string): boolean {
  const year = Number(date.slice(0, 4));
  return year >= 1990 && year <= 2100 && validMonth(date.slice(5, 7));
}

function validMonth(month: string): boolean {
  const m = Number(month);
  return m >= 1 && m <= 12;
}

/** Trim a quote at a word boundary; the ledger already holds verbatim text. */
function clipQuote(quote: string): string {
  const text = quote.replace(/\s+/g, " ").trim();
  if (text.length <= QUOTE_MAX_CHARS) return text;
  const cut = text.slice(0, QUOTE_MAX_CHARS);
  const space = cut.lastIndexOf(" ");
  return `${cut.slice(0, space > QUOTE_MAX_CHARS * 0.6 ? space : QUOTE_MAX_CHARS).trimEnd()}…`;
}

/** Prefer quotes that carry a figure and sit near a readable length. */
function quoteScore(fact: EvidenceFact): number {
  const quote = fact.quote.trim();
  let score = 0;
  if (fact.value) score += 3;
  if (/\d/.test(quote)) score += 2;
  score -= Math.abs(quote.length - QUOTE_IDEAL_CHARS) / 80;
  return score;
}

/** The best grounded quote per source rank. */
export function bestQuotesBySource(facts: EvidenceFact[]): Map<number, string> {
  const best = new Map<number, { score: number; quote: string }>();
  for (const fact of facts) {
    if (!fact.quote?.trim()) continue;
    const score = quoteScore(fact);
    const current = best.get(fact.source);
    if (!current || score > current.score) best.set(fact.source, { score, quote: fact.quote });
  }
  return new Map([...best].map(([rank, { quote }]) => [rank, clipQuote(quote)]));
}

/** Real (non-placeholder) sources as the run publishes them, with quote, domain and date. */
export function toCitedSources(sources: ResearchSource[], facts: EvidenceFact[]): CitedSource[] {
  const quotes = bestQuotesBySource(facts);
  return sources
    .filter((s) => s.type !== "placeholder")
    .map(({ title, url, type, signal, rank, score }) => {
      const cited: CitedSource = { title, url, type, signal, rank, score };
      const quote = quotes.get(rank);
      const domain = sourceDomain(url);
      const date = sourceDate({ title, url });
      if (quote) cited.quote = quote;
      if (domain) cited.domain = domain;
      if (date) cited.date = date;
      return cited;
    });
}
