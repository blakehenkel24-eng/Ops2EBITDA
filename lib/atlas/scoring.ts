import type { ResearchSource } from "./types";

// ─── Term Sets ────────────────────────────────────────────────────────────────

const PE_TERMS = [
  "private equity",
  "acquisition",
  "m&a",
  "sponsor",
  "platform",
];

const MARKET_TERMS = [
  "market size",
  "growth",
  "cagr",
  "revenue",
  "margin",
];

const COMPANY_TERMS = [
  "company",
  "business",
  "founded",
  "ceo",
  "headquarters",
  "employees",
  "revenue",
];

// ─── Scoring ──────────────────────────────────────────────────────────────────

export function scoreSource(source: ResearchSource): number {
  const text = `${source.title} ${source.snippet}`.toLowerCase();
  let score = 0;

  // URL presence
  if (source.url) score += 20;

  // Snippet length
  if (source.snippet.length >= 800) {
    score += 20;
  } else if (source.snippet.length >= 250) {
    score += 10;
  }

  // PE terms
  if (PE_TERMS.some((t) => text.includes(t))) score += 15;

  // Market terms
  if (MARKET_TERMS.some((t) => text.includes(t))) score += 15;

  // Company terms
  if (COMPANY_TERMS.some((t) => text.includes(t))) score += 10;

  // Source type bonuses
  if (source.type === "registry") score += 15;
  if (source.signal === "sec-edgar") score += 10;
  if (source.type === "tavily" || source.type === "exa") score += 8;

  // Placeholder penalty
  if (source.type === "placeholder") score -= 100;

  return score;
}

export function rankSources(sources: ResearchSource[]): ResearchSource[] {
  const scored = sources.map((s) => ({
    ...s,
    score: scoreSource(s),
  }));

  scored.sort((a, b) => b.score - a.score);

  return scored.map((s, i) => ({
    ...s,
    rank: i + 1,
  }));
}

// ─── Relevant Excerpt Selection ───────────────────────────────────────────────

const STOPWORDS = new Set([
  "a", "an", "and", "are", "as", "at", "be", "by", "for", "from", "in", "is",
  "it", "of", "on", "or", "the", "to", "with", "company", "industry", "market",
]);

function queryTerms(query: string): string[] {
  return Array.from(
    new Set(
      query
        .toLowerCase()
        .split(/[^a-z0-9&]+/)
        .filter((t) => t.length > 2 && !STOPWORDS.has(t))
    )
  );
}

/**
 * Pick the passages of `text` most relevant to `query` instead of the page head.
 * Passages are scored by query-term hits plus numeric density (figures matter most
 * for PE memos), then the best ones are kept in original order up to `maxChars`.
 */
export function selectRelevantExcerpt(text: string, query: string, maxChars: number): string {
  if (text.length <= maxChars) return text;

  const terms = queryTerms(query);
  const sentences = text.match(/[^.!?]+[.!?]+(\s|$)|[^.!?]+$/g) ?? [text];

  // Group sentences into ~300-char passages so scoring has enough context.
  const passages: string[] = [];
  let current = "";
  for (const sentence of sentences) {
    current += sentence;
    if (current.length >= 300) {
      passages.push(current.trim());
      current = "";
    }
  }
  if (current.trim()) passages.push(current.trim());

  const scored = passages.map((passage, index) => {
    const lower = passage.toLowerCase();
    const termHits = terms.reduce((sum, t) => sum + (lower.includes(t) ? 1 : 0), 0);
    const numbers = (passage.match(/\$?\d[\d,.]*\s?(%|percent|million|billion|[mbk]\b|x\b)?/gi) ?? []).length;
    return { passage, index, score: termHits * 2 + Math.min(numbers, 6) };
  });

  const chosen: typeof scored = [];
  let used = 0;
  for (const item of [...scored].sort((a, b) => b.score - a.score || a.index - b.index)) {
    if (used + item.passage.length > maxChars) continue;
    chosen.push(item);
    used += item.passage.length + 3;
  }

  if (chosen.length === 0) return text.slice(0, maxChars);

  return chosen
    .sort((a, b) => a.index - b.index)
    .map((c) => c.passage)
    .join(" … ");
}

// ─── Digest Builder ───────────────────────────────────────────────────────────

interface SourceDigestOptions {
  maxSources?: number;
  maxExcerptChars?: number;
}

/** Expects pre-ranked sources (call rankSources first). Matches terminal digest format. */
export function buildSourceDigest(
  sources: ResearchSource[],
  options: SourceDigestOptions = {}
): string {
  if (sources.length === 0) {
    return "No live sources were available. Treat the report as a framework and make source gaps explicit.";
  }

  const maxSources = options.maxSources ?? 32;
  const maxExcerptChars = options.maxExcerptChars ?? 3000;

  return sources
    .slice(0, maxSources)
    .map((s) => {
      const snippet = selectRelevantExcerpt(s.snippet, s.query, maxExcerptChars);
      const lines: string[] = [
        `[${s.rank || "?"}] ${s.title}`,
        `Type: ${s.type} | Score: ${s.score} | Query: ${s.query || "n/a"}`,
        `URL: ${s.url || "n/a"}`,
        `Signal: ${s.signal || "context"}`,
        `Excerpt: ${snippet}`,
      ];
      return lines.join("\n");
    })
    .join("\n\n");
}
