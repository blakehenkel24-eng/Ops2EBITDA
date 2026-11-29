import * as cheerio from "cheerio";
import type { ResearchSource } from "./types";

// ─── DuckDuckGo HTML Scraper ──────────────────────────────────────────────────

export async function searchDuckDuckGo(
  query: string,
  limit = 8
): Promise<ResearchSource[]> {
  const url = `https://duckduckgo.com/html/?q=${encodeURIComponent(query)}`;

  let html: string;
  try {
    const res = await fetch(url, {
      signal: AbortSignal.timeout(10_000),
      headers: {
        "User-Agent":
          "Mozilla/5.0 (compatible; BridgeIQ/1.0; research-bot)",
      },
    });
    if (!res.ok) return [];
    html = await res.text();
  } catch {
    return [];
  }

  const $ = cheerio.load(html);
  const results: ResearchSource[] = [];

  $(".result").each((_i, el) => {
    if (results.length >= limit) return false;

    const titleEl = $(el).find(".result__title a");
    const snippetEl = $(el).find(".result__snippet");

    const rawHref = titleEl.attr("href") ?? "";
    const title = titleEl.text().trim();
    const snippet = snippetEl.text().trim();

    // Normalize DDG redirect URLs — extract `uddg` param
    let resolvedUrl = rawHref;
    try {
      const parsed = new URL(rawHref, "https://duckduckgo.com");
      const uddg = parsed.searchParams.get("uddg");
      if (uddg) resolvedUrl = decodeURIComponent(uddg);
    } catch {
      // keep rawHref
    }

    if (!resolvedUrl || !title) return;

    results.push({
      title,
      url: resolvedUrl,
      type: "web",
      signal: "duckduckgo",
      snippet,
      query,
      rank: 0,
      score: 0,
    });
  });

  return results;
}

// ─── Tavily REST Adapter ──────────────────────────────────────────────────────

interface TavilyResult {
  title: string;
  url: string;
  content: string;
  raw_content?: string | null;
  published_date?: string;
  score?: number;
}

interface TavilyResponse {
  results?: TavilyResult[];
}

const RAW_CONTENT_MAX_CHARS = 20000;
const NEWS_QUERY_PATTERN = /acquisition|M&A|press release|news|sponsor|private equity|funding/i;

export async function searchTavily(
  query: string,
  apiKey: string,
  limit = 8
): Promise<ResearchSource[]> {
  // Deal and news queries want fresh results; everything else is general web.
  const topic = NEWS_QUERY_PATTERN.test(query) ? "news" : "general";

  let data: TavilyResponse;
  try {
    const res = await fetch("https://api.tavily.com/search", {
      method: "POST",
      signal: AbortSignal.timeout(15_000),
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        query,
        max_results: limit,
        search_depth: "advanced",
        include_answer: false,
        // Full page text from Tavily avoids a second fetch (and most scraper blocks).
        include_raw_content: "markdown",
        topic,
        ...(topic === "news" ? { days: 365 } : {}),
      }),
    });
    if (!res.ok) return [];
    data = (await res.json()) as TavilyResponse;
  } catch {
    return [];
  }

  return (data.results ?? []).slice(0, limit).map((r) => ({
    title: r.title ?? "",
    url: r.url ?? "",
    type: "tavily" as const,
    signal: "tavily",
    snippet: pickTavilyText(r),
    query,
    rank: 0,
    score: 0,
  }));
}

function pickTavilyText(result: TavilyResult): string {
  const summary = result.content ?? "";
  const raw = (result.raw_content ?? "").replace(/\s+/g, " ").trim();
  return raw.length > summary.length ? raw.slice(0, RAW_CONTENT_MAX_CHARS) : summary;
}

// ─── Exa REST Adapter ─────────────────────────────────────────────────────────

interface ExaResult {
  title?: string | null;
  url?: string;
  text?: string;
}

/** Exa search with page text in one call. ATLAS_EXA_SEARCH_TYPE picks "auto" (default), "fast", or "deep". */
export async function searchExa(
  query: string,
  apiKey: string,
  limit = 8
): Promise<ResearchSource[]> {
  let data: { results?: ExaResult[] };
  try {
    const res = await fetch("https://api.exa.ai/search", {
      method: "POST",
      signal: AbortSignal.timeout(25_000),
      headers: { "Content-Type": "application/json", "x-api-key": apiKey },
      body: JSON.stringify({
        query,
        type: process.env.ATLAS_EXA_SEARCH_TYPE || "auto",
        numResults: limit,
        contents: { text: { maxCharacters: RAW_CONTENT_MAX_CHARS } },
      }),
    });
    if (!res.ok) return [];
    data = (await res.json()) as { results?: ExaResult[] };
  } catch {
    return [];
  }

  return (data.results ?? []).slice(0, limit).map((r) => ({
    title: r.title ?? "",
    url: r.url ?? "",
    type: "exa" as const,
    signal: "exa",
    snippet: (r.text ?? "").replace(/\s+/g, " ").trim(),
    query,
    rank: 0,
    score: 0,
  }));
}

/**
 * Primary web search. ATLAS_SEARCH_PROVIDER=exa|tavily forces one; otherwise Tavily if its key
 * is set, then Exa, then the keyless DuckDuckGo scrape.
 */
export function searchWeb(query: string, limit: number): Promise<ResearchSource[]> {
  const tavilyKey = process.env.TAVILY_API_KEY;
  const exaKey = process.env.EXA_API_KEY;
  const provider = process.env.ATLAS_SEARCH_PROVIDER;
  if (provider === "exa" && exaKey) return searchExa(query, exaKey, limit);
  if (tavilyKey) return searchTavily(query, tavilyKey, limit);
  if (exaKey) return searchExa(query, exaKey, limit);
  return searchDuckDuckGo(query, limit);
}

/** SEC asks for a contact in the User-Agent; set SEC_USER_AGENT="AppName contact@example.com". */
const SEC_USER_AGENT = process.env.SEC_USER_AGENT || "AtlasIQ/1.0 research";

// ─── Page Text Fetcher ────────────────────────────────────────────────────────

export async function fetchPageText(url: string): Promise<string> {
  let html: string;
  try {
    const res = await fetch(url, {
      signal: AbortSignal.timeout(12_000),
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
      },
    });
    if (!res.ok) return "";
    html = await res.text();
  } catch {
    return "";
  }

  const $ = cheerio.load(html);

  // Remove non-content elements
  $(
    "script, style, noscript, head, nav, footer, header, " +
    "aside, .sidebar, .nav, .footer, .header, .menu, .breadcrumb, " +
    ".cookie, .banner, .ad, .advertisement, .social-share, " +
    ".related-posts, .comments, form, iframe, [role='navigation'], " +
    "[role='banner'], [role='complementary']"
  ).remove();

  // Prefer article/main content selectors
  const articleSelectors = [
    "article",
    "[role='main']",
    "main",
    ".post-content",
    ".article-content",
    ".entry-content",
    ".content-body",
    "#content",
    ".prose",
  ];

  let text = "";
  for (const sel of articleSelectors) {
    const el = $(sel);
    if (el.length > 0) {
      text = el.text().replace(/\s+/g, " ").trim();
      if (text.length > 200) break;
    }
  }

  // Fallback to body if no article container found
  if (text.length < 200) {
    text = $("body").text().replace(/\s+/g, " ").trim();
  }

  // Keep more than the digest needs; selectRelevantExcerpt picks the useful passages.
  return text.slice(0, 20000);
}

// ─── SEC EDGAR Full-Text Search ──────────────────────────────────────────────

interface EdgarSource {
  ciks?: string[];
  display_names?: string[];
  file_date?: string;
  form?: string;
  file_type?: string;
  file_description?: string;
  adsh?: string;
  period_ending?: string;
}

interface EdgarResponse {
  hits?: {
    hits?: { _source: EdgarSource; _id: string }[];
  };
}

function buildEdgarFilingUrl(cik: string, accession: string, filename: string): string {
  const cleanCik = cik.replace(/^0+/, "");
  return `https://www.sec.gov/Archives/edgar/data/${cleanCik}/${accession}/${filename}`;
}

export async function searchEdgar(
  query: string,
  limit = 5
): Promise<ResearchSource[]> {
  // Fetch more results and filter client-side for recent filings
  const fetchSize = limit * 10;
  const url = `https://efts.sec.gov/LATEST/search-index?q=${encodeURIComponent(query)}&forms=10-K,10-Q&size=${fetchSize}`;

  let data: EdgarResponse;
  try {
    const res = await fetch(url, {
      signal: AbortSignal.timeout(10_000),
      headers: {
        "User-Agent": SEC_USER_AGENT,
        Accept: "application/json",
      },
    });
    if (!res.ok) return [];
    data = (await res.json()) as EdgarResponse;
  } catch {
    return [];
  }

  const hits = data.hits?.hits ?? [];
  const sources: ResearchSource[] = [];

  // Filter for recent filings (2022+) and primary documents (not exhibits)
  const recentHits = hits.filter((h) => {
    const fileDate = h._source.file_date ?? "";
    const fileType = h._source.file_type ?? h._source.form ?? "";
    return fileDate >= "2022-01-01" && /^10-[KQ]/.test(fileType);
  });

  // Deduplicate by company (keep most recent filing per company)
  const seenCompanies = new Set<string>();
  for (const hit of recentHits) {
    if (sources.length >= limit) break;
    const s = hit._source;
    const companyKey = s.ciks?.[0] ?? "";
    if (seenCompanies.has(companyKey)) continue;
    seenCompanies.add(companyKey);

    const idParts = hit._id.split(":");
    const accession = idParts[0] ?? "";
    const filename = idParts[1] ?? "";
    const cik = s.ciks?.[0] ?? "";
    const displayName = s.display_names?.[0]?.replace(/\s*\(CIK.*/, "") ?? "Unknown";

    const filingUrl = cik && accession && filename
      ? buildEdgarFilingUrl(cik, accession, filename)
      : "";

    sources.push({
      title: `[SEC] ${displayName} — ${s.form ?? s.file_type ?? "Filing"} (${s.file_date ?? ""})`,
      url: filingUrl,
      type: "registry" as const,
      signal: "sec-edgar",
      snippet: s.file_description ?? `${s.form} filing`,
      query,
      rank: 0,
      score: 0,
    });
  }

  return sources;
}

export async function searchEdgarCompany(
  companyName: string,
  limit = 3
): Promise<ResearchSource[]> {
  // Search for the company name in quotes to get exact matches, 10-K only for depth
  const url = `https://efts.sec.gov/LATEST/search-index?q=%22${encodeURIComponent(companyName)}%22&forms=10-K&size=${limit}`;

  let data: EdgarResponse;
  try {
    const res = await fetch(url, {
      signal: AbortSignal.timeout(10_000),
      headers: {
        "User-Agent": SEC_USER_AGENT,
        Accept: "application/json",
      },
    });
    if (!res.ok) return [];
    data = (await res.json()) as EdgarResponse;
  } catch {
    return [];
  }

  const hits = data.hits?.hits ?? [];
  const sources: ResearchSource[] = [];

  for (const hit of hits.slice(0, limit)) {
    const s = hit._source;
    const idParts = hit._id.split(":");
    const accession = idParts[0] ?? "";
    const filename = idParts[1] ?? "";
    const cik = s.ciks?.[0] ?? "";
    const displayName = s.display_names?.[0]?.replace(/\s*\(CIK.*/, "") ?? companyName;

    const filingUrl = cik && accession && filename
      ? buildEdgarFilingUrl(cik, accession, filename)
      : "";

    // Extract filing text for richer snippets
    let snippet = s.file_description ?? `${s.form} filing by ${displayName}`;
    if (filingUrl) {
      const pageText = await fetchPageText(filingUrl);
      if (pageText.length > 200) {
        snippet = pageText;
      }
    }

    sources.push({
      title: `[SEC] ${displayName} — ${s.form ?? "10-K"} (${s.file_date ?? ""})`,
      url: filingUrl,
      type: "registry" as const,
      signal: "sec-edgar",
      snippet,
      query: companyName,
      rank: 0,
      score: 0,
    });
  }

  return sources;
}

// ─── Query Generators ─────────────────────────────────────────────────────────

export function getMarketQueries(market: string): string[] {
  return [
    `${market} market size growth CAGR forecast segments customer end markets`,
    `${market} total addressable market TAM penetration whitespace`,
    `${market} value chain business model margins cost structure`,
    `${market} industry KPIs EBITDA margin gross margin benchmarks`,
    `${market} valuation multiples EV EBITDA transaction multiples public comps`,
    `${market} demand drivers regulation trends cyclicality`,
    `${market} trade association industry report statistics`,
    `${market} regulatory compliance OSHA FDA USDA EPA state requirements`,
    `${market} leading companies competitors market share`,
    `${market} public companies annual report 10-K competitors`,
    `${market} private equity acquisitions M&A sponsor-backed companies`,
    `${market} market fragmentation regional providers consolidation roll-up`,
    `${market} customer concentration contract renewal outsourcing trends`,
    `${market} labor costs wage inflation retention utilization`,
    `${market} pricing margin pressure input costs`,
    `${market} unit economics capex working capital retention churn utilization`,
  ];
}

export function getCompanyQueries(company: string): string[] {
  return [
    `${company} company overview products services customers`,
    `${company} official website services locations leadership`,
    `${company} competitors market positioning alternatives`,
    `${company} ownership funding investors acquisition private equity`,
    `${company} parent company sponsor investor acquisition press release`,
    `${company} revenue growth employees locations leadership`,
    `${company} LinkedIn employees locations management`,
    `${company} customer reviews case studies contracts partnerships`,
    `${company} news press release expansion acquisition partnership`,
    `${company} industry market size growth drivers end markets`,
    `${company} regulatory compliance OSHA FDA USDA EPA violations`,
    `${company} lawsuits complaints safety violations enforcement`,
    `${company} jobs hiring wages operations locations`,
    `${company} platform add-on acquisition sponsor fit`,
  ];
}

// ─── Gather Sources ───────────────────────────────────────────────────────────

export interface GatherSourcesOptions {
  searchLimit?: number;
  edgarQueryLimit?: number;
  edgarResultLimit?: number;
}

export async function gatherSources(
  queries: string[],
  tavilyApiKey?: string,
  mode?: "market" | "company" | "chat",
  options: GatherSourcesOptions = {}
): Promise<ResearchSource[]> {
  const searchLimit = options.searchLimit ?? 8;
  const edgarQueryLimit = options.edgarQueryLimit ?? 5;
  const edgarResultLimit = options.edgarResultLimit ?? 4;

  // Primary search: Tavily (preferred) or DuckDuckGo
  const primaryResults = await Promise.all(
    queries.map((q) =>
      tavilyApiKey && process.env.ATLAS_SEARCH_PROVIDER !== "exa"
        ? searchTavily(q, tavilyApiKey, searchLimit)
        : searchWeb(q, searchLimit)
    )
  );

  // SEC EDGAR: run sector/company-relevant queries in parallel
  const edgarQueries = queries
    .filter((q) =>
      /market size|tam|revenue|margin|growth|M&A|acquisition|competitor|public companies|10-K|valuation/i.test(q)
    )
    .slice(0, edgarQueryLimit);

  const edgarResults = await Promise.all(
    edgarQueries.map((q) => searchEdgar(q, edgarResultLimit))
  );

  const flat = [...primaryResults.flat(), ...edgarResults.flat()];

  // Deduplicate by URL (prefer first occurrence), then by title if no URL
  const seenUrls = new Set<string>();
  const seenTitles = new Set<string>();
  const deduped: ResearchSource[] = [];

  for (const source of flat) {
    const urlKey = source.url.trim().toLowerCase();
    const titleKey = source.title.trim().toLowerCase();

    if (urlKey && seenUrls.has(urlKey)) continue;
    if (!urlKey && titleKey && seenTitles.has(titleKey)) continue;

    if (urlKey) seenUrls.add(urlKey);
    if (titleKey) seenTitles.add(titleKey);
    deduped.push(source);
  }

  return deduped;
}
