import { describe, expect, it } from "vitest";
import { bestQuotesBySource, sourceDate, sourceDomain, toCitedSources } from "./cited-sources";
import type { EvidenceFact } from "./evidence";
import type { ResearchSource } from "./types";

const fact = (source: number, quote: string, value?: string): EvidenceFact => ({ claim: "c", quote, section: "S", source, value });
const src = (rank: number, over: Partial<ResearchSource> = {}): ResearchSource => ({
  title: `Source ${rank}`,
  url: `https://www.example${rank}.com/a`,
  type: "tavily",
  signal: "tavily",
  snippet: "long text",
  query: "q",
  rank,
  score: 50,
  ...over,
});

describe("sourceDomain", () => {
  it("strips www and survives bad URLs", () => {
    expect(sourceDomain("https://www.sec.gov/Archives/x")).toBe("sec.gov");
    expect(sourceDomain("not a url")).toBeUndefined();
    expect(sourceDomain("")).toBeUndefined();
  });
});

describe("sourceDate", () => {
  it("reads SEC title dates and URL path dates", () => {
    expect(sourceDate({ title: "[SEC] Rollins — 10-K (2024-02-15)", url: "" })).toBe("2024-02-15");
    expect(sourceDate({ title: "x", url: "https://news.com/2025/03/12/deal" })).toBe("2025-03-12");
    expect(sourceDate({ title: "x", url: "https://blog.com/2025/3/deal" })).toBe("2025-03");
    expect(sourceDate({ title: "x", url: "https://site.com/p/2025-11-04-pest" })).toBe("2025-11-04");
  });
  it("leaves undated sources alone", () => {
    expect(sourceDate({ title: "Company profile", url: "https://tracxn.com/d/companies/anticimex" })).toBeUndefined();
    expect(sourceDate({ title: "x", url: "https://site.com/2025/13/" })).toBeUndefined();
  });
});

describe("bestQuotesBySource", () => {
  it("prefers a quote with a figure near a readable length, and clips long ones", () => {
    const quotes = bestQuotesBySource([
      fact(1, "The company operates in many markets across the world."),
      fact(1, "Revenue reached SEK 15.8 billion in 2024, up 12 percent on the prior year.", "15.8"),
      fact(2, `${"word ".repeat(80)}end`),
      fact(3, "   "),
    ]);
    expect(quotes.get(1)).toMatch(/^Revenue reached/);
    expect(quotes.get(2)!.length).toBeLessThanOrEqual(281);
    expect(quotes.get(2)).toMatch(/…$/);
    expect(quotes.has(3)).toBe(false);
  });
});

describe("toCitedSources", () => {
  it("drops placeholders and attaches quote, domain and date", () => {
    const cited = toCitedSources(
      [src(1), src(2, { type: "placeholder" }), src(3, { url: "https://www.sec.gov/x", title: "[SEC] Acme — 10-K (2024-02-15)" })],
      [fact(3, "Net revenue was $3.1 billion for fiscal 2023.", "3.1")]
    );
    expect(cited.map((c) => c.rank)).toEqual([1, 3]);
    expect(cited[0]).toEqual({ title: "Source 1", url: "https://www.example1.com/a", type: "tavily", signal: "tavily", rank: 1, score: 50, domain: "example1.com" });
    expect(cited[1]).toMatchObject({ domain: "sec.gov", date: "2024-02-15", quote: "Net revenue was $3.1 billion for fiscal 2023." });
    expect(cited[1]).not.toHaveProperty("snippet");
  });
});
