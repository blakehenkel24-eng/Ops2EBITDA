import { generateAtlasText, utilityReasoning } from "./llm";
import { parsePlannedQueries } from "./query-planner";
import { selectRelevantExcerpt } from "./scoring";
import type { ResearchSource } from "./types";

type ReportMode = "market" | "company";

/** One fact pulled from a source. `source` is the source's rank, so `[source]` is a valid citation. */
export interface EvidenceFact {
  claim: string;
  value?: string;
  unit?: string;
  period?: string;
  quote: string;
  section: string;
  source: number;
}

const MAX_FACTS_PER_SOURCE = 8;
const MIN_QUOTE_CHARS = 12;
const DEFAULT_EXTRACT_CONCURRENCY = 8;
const DEFAULT_EXTRACT_TIMEOUT_MS = 20_000;
const DEFAULT_EXTRACT_SOURCE_CHARS = 8000;
const DEFAULT_LEDGER_FACTS_PER_SECTION = 12;
const LEDGER_QUOTE_CHARS = 180;

/** Lowercase, unify curly quotes and dashes, collapse whitespace: what "verbatim" means for grounding. */
export function normalizeForMatch(text: string): string {
  return text
    .toLowerCase()
    .replace(/[‘’‚′]/g, "'")
    .replace(/[“”„″]/g, '"')
    .replace(/[‐-―−]/g, "-")
    .replace(/\s+/g, " ")
    .trim();
}

function normalizeHeading(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

function optionalText(value: unknown): string | undefined {
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  if (typeof value !== "string") return undefined;
  const text = value.replace(/\s+/g, " ").trim();
  return text || undefined;
}

/** Parse the extractor's JSON. Facts with no claim, no quote, or an unknown section are dropped. */
export function parseExtractedFacts(raw: string, sections: string[], source: number): EvidenceFact[] {
  const start = raw.search(/[[{]/);
  const end = Math.max(raw.lastIndexOf("}"), raw.lastIndexOf("]"));
  if (start === -1 || end <= start) return [];

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw.slice(start, end + 1));
  } catch {
    return [];
  }
  const items = Array.isArray(parsed)
    ? parsed
    : parsed && typeof parsed === "object" && Array.isArray((parsed as { facts?: unknown }).facts)
      ? (parsed as { facts: unknown[] }).facts
      : [];

  const byHeading = new Map(sections.map((s) => [normalizeHeading(s), s]));
  const facts: EvidenceFact[] = [];
  for (const item of items) {
    if (!item || typeof item !== "object") continue;
    const record = item as Record<string, unknown>;
    const claim = optionalText(record.claim);
    const quote = optionalText(record.quote);
    const section = byHeading.get(normalizeHeading(String(record.section ?? "")));
    if (!claim || !quote || !section) continue;
    facts.push({
      claim,
      value: optionalText(record.value),
      unit: optionalText(record.unit),
      period: optionalText(record.period),
      quote,
      section,
      source,
    });
    if (facts.length >= MAX_FACTS_PER_SOURCE) break;
  }
  return facts;
}

/** Keep only facts whose quote appears verbatim (after normalization) in the source text. */
export function groundFacts(facts: EvidenceFact[], sourceText: string): EvidenceFact[] {
  const haystack = normalizeForMatch(sourceText);
  return facts.filter((fact) => {
    const needle = normalizeForMatch(fact.quote);
    return needle.length >= MIN_QUOTE_CHARS && haystack.includes(needle);
  });
}

/** Run `fn` over `items` with at most `limit` in flight; results keep input order. */
export async function mapWithConcurrency<T, R>(
  items: T[],
  limit: number,
  fn: (item: T) => Promise<R>
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const index = next++;
      results[index] = await fn(items[index]);
    }
  };
  await Promise.all(Array.from({ length: Math.min(Math.max(1, limit), items.length) }, worker));
  return results;
}

/** Resolve with `fallback` once `signal` aborts or `promise` rejects, so a slow stage cannot hold up the report. */
export function untilAborted<T>(promise: Promise<T>, signal: AbortSignal, fallback: T): Promise<T> {
  if (signal.aborted) return Promise.resolve(fallback);
  return new Promise((resolve) => {
    const onAbort = () => resolve(fallback);
    signal.addEventListener("abort", onAbort, { once: true });
    promise
      .then(resolve, () => resolve(fallback))
      .finally(() => signal.removeEventListener("abort", onAbort));
  });
}

export interface ExtractOptions {
  mode: ReportMode;
  subject: string;
  sections: string[];
  signal?: AbortSignal;
  model?: string;
  timeoutMs?: number;
  concurrency?: number;
  sourceChars?: number;
}

function buildExtractPrompt(source: ResearchSource, text: string, options: ExtractOptions): string {
  return `Subject (${options.mode} research): ${options.subject}
Source [${source.rank}]: ${source.title}

Report sections:
${options.sections.map((s) => `- ${s}`).join("\n")}

Extract up to ${MAX_FACTS_PER_SOURCE} facts from the source text that a private equity memo on the subject would use in one of these sections. Prefer figures (market size, growth, margins, multiples, deal values, counts, dates), named companies, owners, sponsors, and transactions. Skip boilerplate, navigation text, and facts unrelated to the subject.

Each fact is an object:
- "claim": one sentence stating the fact in your words
- "value", "unit", "period": the key figure as written, its unit, and the year or period it covers (omit any that do not apply)
- "quote": the exact sentence or clause from the source that states the fact, copied character for character, 8 to 40 words, no ellipses
- "section": the one section name from the list above it best supports, copied exactly

Reply with only JSON: {"facts": [ ... ]}. If nothing qualifies, reply {"facts": []}.

Source text:
${text}`;
}

/** Extract and ground facts from one source. Throws on model failure; callers decide how to degrade. */
export async function extractSourceFacts(
  source: ResearchSource,
  options: ExtractOptions
): Promise<EvidenceFact[]> {
  const text = selectRelevantExcerpt(
    source.snippet,
    `${options.subject} ${source.query}`,
    options.sourceChars ?? DEFAULT_EXTRACT_SOURCE_CHARS
  );
  const timeout = AbortSignal.timeout(options.timeoutMs ?? DEFAULT_EXTRACT_TIMEOUT_MS);
  const raw = await generateAtlasText({
    system: "You extract verifiable evidence for private equity research. Reply with only JSON, no prose.",
    messages: [{ role: "user", content: buildExtractPrompt(source, text, options) }],
    temperature: 0,
    maxOutputTokens: 4000,
    jsonMode: true,
    model: options.model,
    reasoningEffort: utilityReasoning(),
    signal: options.signal ? AbortSignal.any([options.signal, timeout]) : timeout,
  });
  return groundFacts(parseExtractedFacts(raw, options.sections, source.rank), source.snippet);
}

/**
 * Build the fact ledger for `sources` (already ranked and trimmed by the caller). Never throws:
 * a source whose extraction fails or times out contributes no facts, and the writer falls back
 * to the digest for it.
 */
export async function buildFactLedger(
  sources: ResearchSource[],
  options: ExtractOptions
): Promise<EvidenceFact[]> {
  const usable = sources.filter((s) => s.type !== "placeholder" && s.snippet.trim());
  const perSource = await mapWithConcurrency(
    usable,
    options.concurrency ?? DEFAULT_EXTRACT_CONCURRENCY,
    async (source) => {
      if (options.signal?.aborted) return [];
      try {
        return await extractSourceFacts(source, options);
      } catch {
        return [];
      }
    }
  );

  const seen = new Set<string>();
  return perSource.flat().filter((fact) => {
    const key = `${fact.source}:${normalizeForMatch(fact.quote)}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** Sections with fewer than `minFacts` facts, in section order. */
export function findThinSections(facts: EvidenceFact[], sections: string[], minFacts: number): string[] {
  const counts = new Map<string, number>();
  for (const fact of facts) counts.set(fact.section, (counts.get(fact.section) ?? 0) + 1);
  return sections.filter((section) => (counts.get(section) ?? 0) < minFacts);
}

function clip(text: string, max: number): string {
  return text.length <= max ? text : `${text.slice(0, max - 1).trimEnd()}…`;
}

/** Compact ledger text grouped by section, best-ranked sources first. Empty string when there are no facts. */
export function formatLedger(
  facts: EvidenceFact[],
  sections: string[],
  maxPerSection = DEFAULT_LEDGER_FACTS_PER_SECTION
): string {
  const blocks: string[] = [];
  for (const section of sections) {
    const inSection = facts
      .filter((f) => f.section === section)
      .sort((a, b) => a.source - b.source)
      .slice(0, maxPerSection);
    if (inSection.length === 0) continue;
    const lines = inSection.map((f) => {
      const figure = [f.value && [f.value, f.unit].filter(Boolean).join(" "), f.period]
        .filter(Boolean)
        .join(", ");
      return `- ${f.claim}${figure ? ` (${figure})` : ""} [${f.source}] | "${clip(f.quote, LEDGER_QUOTE_CHARS)}"`;
    });
    blocks.push(`### ${section}\n${lines.join("\n")}`);
  }
  return blocks.join("\n\n");
}

export interface GapQueryOptions {
  mode: ReportMode;
  subject: string;
  thinSections: string[];
  existingQueries: string[];
  maxQueries: number;
  signal?: AbortSignal;
}

/** One or two follow-up queries per thin section from the planner model. Returns [] on any failure. */
export async function planGapQueries(options: GapQueryOptions): Promise<string[]> {
  const limit = Math.min(options.maxQueries, options.thinSections.length * 2);
  if (limit <= 0) return [];
  const timeout = AbortSignal.timeout(15_000);

  try {
    const text = await generateAtlasText({
      system:
        "You plan web research for a private equity analyst. Reply with only a JSON array of search query strings, no prose.",
      messages: [
        {
          role: "user",
          content: `Subject (${options.mode} research): ${options.subject}

A first research pass found little evidence for these memo sections:
${options.thinSections.map((s) => `- ${s}`).join("\n")}

Write 1 or 2 specific web search queries per section (at most ${limit} in total) that would find sourced facts for it: figures, named companies, transactions, filings, or trade-press coverage. Do not repeat these queries already run:
${options.existingQueries.map((q) => `- ${q}`).join("\n")}`,
        },
      ],
      temperature: 0.4,
      maxOutputTokens: 1500,
      reasoningEffort: utilityReasoning(),
      model: process.env.OPENROUTER_PLANNER_MODEL || process.env.OPENROUTER_MODEL,
      signal: options.signal ? AbortSignal.any([options.signal, timeout]) : timeout,
    });
    const ran = new Set(options.existingQueries.map((q) => q.toLowerCase().trim()));
    return parsePlannedQueries(text)
      .filter((q) => !ran.has(q.toLowerCase()))
      .slice(0, limit);
  } catch {
    return [];
  }
}

/**
 * Drop `added` sources already in `existing` (by URL, else title) and number the rest after the
 * highest existing rank, so every citation already issued keeps pointing at the same source.
 */
export function appendNewSources(existing: ResearchSource[], added: ResearchSource[]): ResearchSource[] {
  const key = (s: ResearchSource) => s.url.trim().toLowerCase() || `title:${s.title.trim().toLowerCase()}`;
  const seen = new Set(existing.map(key));
  const base = existing.reduce((max, s) => Math.max(max, s.rank || 0), 0);
  const fresh: ResearchSource[] = [];
  for (const source of added) {
    const k = key(source);
    if (seen.has(k)) continue;
    seen.add(k);
    fresh.push({ ...source, rank: base + fresh.length + 1 });
  }
  return fresh;
}
