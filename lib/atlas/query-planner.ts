import { generateAtlasText, utilityReasoning } from "./llm";
import { getCompanyQueries, getMarketQueries } from "./research";

const MIN_PLANNED_QUERIES = 8;
const MAX_PLANNED_QUERIES = 14;

const MARKET_FOCUS = `Cover: market size and growth; segmentation by service line or customer type; unit economics and margin benchmarks; valuation and transaction multiples; sponsor-backed platforms and recent add-on M&A; public comps and their 10-K disclosures; regulation; labor and input-cost pressure; fragmentation and the top players' share.`;

const COMPANY_FOCUS = `Cover: what the company does and where; the official website and leadership; ownership, funding and sponsor history; revenue, headcount and growth signals; customers and contracts; direct competitors; regulatory, legal or safety issues; recent news and acquisitions; hiring signals. If the name is ambiguous or common, add the industry and likely location to every query so results are about the right company.`;

export function parsePlannedQueries(raw: string): string[] {
  const start = raw.indexOf("[");
  const end = raw.lastIndexOf("]");
  if (start === -1 || end <= start) return [];

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw.slice(start, end + 1));
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];

  const seen = new Set<string>();
  const queries: string[] = [];
  for (const item of parsed) {
    if (typeof item !== "string") continue;
    const query = item.replace(/\s+/g, " ").trim();
    const key = query.toLowerCase();
    if (query.length < 8 || query.length > 160 || seen.has(key)) continue;
    seen.add(key);
    queries.push(query);
    if (queries.length >= MAX_PLANNED_QUERIES) break;
  }
  return queries;
}

/**
 * Ask a fast model for tailored web queries. Falls back to the fixed templates on any
 * failure or a thin result, so a planner outage never blocks a report.
 */
export async function planQueries(
  mode: "market" | "company",
  subject: string,
  signal?: AbortSignal
): Promise<{ queries: string[]; planned: boolean }> {
  const fallback = mode === "market" ? getMarketQueries(subject) : getCompanyQueries(subject);

  try {
    const text = await generateAtlasText({
      system:
        "You plan web research for a private equity analyst. Reply with only a JSON array of search query strings, no prose.",
      messages: [
        {
          role: "user",
          content: `Subject (${mode} research): ${subject}

Write ${MIN_PLANNED_QUERIES + 2}-${MAX_PLANNED_QUERIES} distinct, specific web search queries that together build a deep, source-backed PE memo.
${mode === "market" ? MARKET_FOCUS : COMPANY_FOCUS}
Use the terms practitioners and trade press actually use, include relevant sub-segments and synonyms, and avoid near-duplicate queries.`,
        },
      ],
      temperature: 0.4,
      maxOutputTokens: 2500,
      reasoningEffort: utilityReasoning(),
      model: process.env.OPENROUTER_PLANNER_MODEL || process.env.OPENROUTER_MODEL,
      signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(20_000)]) : AbortSignal.timeout(20_000),
    });

    const queries = parsePlannedQueries(text);
    if (queries.length >= MIN_PLANNED_QUERIES) return { queries, planned: true };
  } catch {
    // fall through to templates
  }

  return { queries: fallback, planned: false };
}
