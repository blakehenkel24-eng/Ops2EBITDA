interface LibraryChunk {
  id: string;
  source_title: string;
  location: string;
  text: string;
  similarity: number;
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

/** Best-effort: the library enriches answers, so any failure returns no chunks rather than breaking a report. */
export async function searchOperatingLibrary(
  query: string,
  limit = 5
): Promise<LibraryChunk[]> {
  const openRouterKey = process.env.OPENROUTER_API_KEY;
  const supabaseUrl = process.env.SUPABASE_URL;
  const supabaseKey = process.env.SUPABASE_SERVICE_KEY;

  if (!openRouterKey || !supabaseUrl || !supabaseKey) return [];

  try {
    const queryEmbedding = await embedQuery(query, openRouterKey);
    if (!queryEmbedding) return [];

    const response = await fetch(`${supabaseUrl}/rest/v1/rpc/match_operating_chunks`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: supabaseKey,
        Authorization: `Bearer ${supabaseKey}`,
      },
      body: JSON.stringify({
        query_embedding: queryEmbedding,
        match_count: limit,
        match_threshold: 0.3,
      }),
      signal: AbortSignal.timeout(10_000),
    });

    if (!response.ok) return [];
    return (await response.json()) as LibraryChunk[];
  } catch {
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
