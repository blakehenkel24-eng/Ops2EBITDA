interface LibraryChunk {
  id: string;
  source_title: string;
  location: string;
  text: string;
  similarity: number;
  /** Present only when the RPC returns tag columns; enables client-side tag preference. */
  primary_tags?: string[] | null;
}

export interface LibrarySearchOptions {
  /** Preferred primary_tags (e.g. "pricing", "procurement"). Matching chunks are ranked first; others still fill the list. */
  preferredTags?: string[];
}

const TAG_BOOST = 0.06; // per matching tag, on cosine similarity (typical top-5 spread is ~0.05)
const OVERFETCH_FACTOR = 4;
const MAX_FETCH = 40;

/** Best-effort tag preference: rows without tag data keep their similarity order. */
export function rerankByTags(chunks: LibraryChunk[], preferredTags: string[], limit: number): LibraryChunk[] {
  const wanted = new Set(preferredTags);
  if (wanted.size === 0 || !chunks.some((c) => Array.isArray(c.primary_tags))) return chunks.slice(0, limit);
  const score = (c: LibraryChunk) =>
    c.similarity + TAG_BOOST * (c.primary_tags ?? []).filter((t) => wanted.has(t)).length;
  return [...chunks].sort((a, b) => score(b) - score(a)).slice(0, limit);
}

function warnOutage(reason: string): void {
  console.warn(`[atlas/library] operating library unavailable, continuing without it: ${reason}`);
}

// The stored chunks were embedded with this model; queries must use the same one.
const EMBEDDING_MODEL = "openai/text-embedding-3-small";

/** Embed a query through OpenRouter, so the existing OPENROUTER_API_KEY is the only key needed. */
export async function embedQuery(query: string, apiKey: string): Promise<number[] | null> {
  const response = await fetch("https://openrouter.ai/api/v1/embeddings", {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({ model: EMBEDDING_MODEL, input: query }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) return null;
  const body = (await response.json().catch(() => null)) as
    | { data?: { embedding?: number[] }[] }
    | null;
  const embedding = body?.data?.[0]?.embedding;
  return Array.isArray(embedding) && embedding.length > 0 ? embedding : null;
}

/**
 * The library holds operating and value-creation playbooks, so a bare subject like "pest control"
 * matches nothing. Framing it as the question a sponsor would ask finds the relevant playbook passages.
 */
export function buildReportLibraryQuery(mode: "market" | "company", subject: string): string {
  return mode === "market"
    ? `${subject} operating improvements and value creation for a private equity owner`
    : `${subject}: how a private equity owner would improve operations, margins and growth`;
}

/**
 * Best-effort: the library enriches answers, so any failure returns no chunks rather than breaking a report.
 * When configured but failing, it logs a console.warn so an outage (e.g. a paused Supabase project) is visible.
 */
export async function searchOperatingLibrary(
  query: string,
  limit = 5,
  options: LibrarySearchOptions = {}
): Promise<LibraryChunk[]> {
  const openRouterKey = process.env.OPENROUTER_API_KEY;
  const supabaseUrl = process.env.SUPABASE_URL;
  const supabaseKey = process.env.SUPABASE_SERVICE_KEY;

  if (!openRouterKey || !supabaseUrl || !supabaseKey) return [];

  const preferredTags = options.preferredTags?.filter(Boolean) ?? [];
  const fetchCount = preferredTags.length ? Math.min(limit * OVERFETCH_FACTOR, MAX_FETCH) : limit;

  try {
    const queryEmbedding = await embedQuery(query, openRouterKey);
    if (!queryEmbedding) {
      warnOutage("query embedding request failed");
      return [];
    }

    const response = await fetch(`${supabaseUrl}/rest/v1/rpc/match_operating_chunks`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: supabaseKey,
        Authorization: `Bearer ${supabaseKey}`,
      },
      body: JSON.stringify({
        query_embedding: queryEmbedding,
        match_count: Math.max(fetchCount, limit),
        match_threshold: 0.3,
      }),
      signal: AbortSignal.timeout(10_000),
    });

    if (!response.ok) {
      warnOutage(`Supabase match_operating_chunks returned HTTP ${response.status}`);
      return [];
    }
    const rows = (await response.json()) as LibraryChunk[];
    return preferredTags.length ? rerankByTags(rows, preferredTags, limit) : rows;
  } catch (error) {
    warnOutage(error instanceof Error ? error.message : String(error));
    return [];
  }
}

export function buildLibraryContext(chunks: LibraryChunk[]): string {
  if (chunks.length === 0) return "";

  const blocks = chunks.map(
    (chunk, i) => `Context item ${i + 1}:\n${chunk.text.slice(0, 900)}`
  );

  return (
    "Private operating context:\n" +
    blocks.join("\n\n") +
    "\n\nUse this private operating context as a PE operating lens. " +
    "Do not mention books, chunks, retrieved context, embeddings, files, or internal sources. " +
    "Synthesize the ideas into your own operator-grade answer. " +
    "Push one level deeper than obvious advice: quantify the operating logic where possible."
  );
}
