import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./llm", () => ({ generateAtlasText: vi.fn(), utilityReasoning: () => "off" }));
vi.mock("./data/census-cbp", () => ({ findNaics: vi.fn(), getSizeProfile: vi.fn() }));
vi.mock("./data/sec-xbrl", () => ({
  resolveCompany: vi.fn(),
  getCompanyFinancials: vi.fn(),
  getCompsFinancials: vi.fn(),
}));

import { generateAtlasText } from "./llm";
import { findNaics, getSizeProfile } from "./data/census-cbp";
import { getCompanyFinancials, getCompsFinancials, resolveCompany } from "./data/sec-xbrl";
import { gatherStructuredData, resolveExhibitCitations, resetStructuredDataWarning } from "./structured-data";

const llm = vi.mocked(generateAtlasText);

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- loose fixtures for mocked connectors
function src(signal: string, title: string, url: string, snippet = ""): any {
  return { title, url, type: "registry", signal, snippet, query: "", rank: 0, score: 0.9 };
}
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- loose fixtures for mocked connectors
const SIZE: any = {
  profile: { naics: "561710", year: 2022 },
  source: src("census-cbp", "Census CBP 2022: NAICS 561710 establishment size distribution", "https://x/cbp?a=1&NAICS2017=561710&LFO=001"),
  chartRows: [
    { band: "1-4", establishments: 100, sharePct: 60 },
    { band: "5-9", establishments: 40, sharePct: 24 },
  ],
};
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- loose fixtures for mocked connectors
function comp(ticker: string, growth: number, margin: number): any {
  const years = [2021, 2022, 2023].map((y, i) => ({
    fiscalYear: y, revenue: (1000 + i * 100) * 1e6, ebitdaApprox: margin * 10 * 1e6 * (1 + i / 10),
  }));
  years[2].ebitdaApprox = (margin / 100) * years[2].revenue;
  return {
    company: { cik: "1", ticker, name: ticker + " Inc" },
    candidates: [],
    financials: { company: { cik: "1", ticker, name: ticker + " Inc" }, years, revenueCagrPct: growth },
    source: src("sec-xbrl", `${ticker} - SEC XBRL financials`, "https://sec", `${ticker} Inc (${ticker}) - SEC XBRL`),
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  resetStructuredDataWarning();
  vi.spyOn(console, "warn").mockImplementation(() => {});
  process.env.CENSUS_API_KEY = "k";
  process.env.SEC_USER_AGENT = "Test test@example.invalid";
  process.env.OPENROUTER_API_KEY = "k";
  delete process.env.ATLAS_STRUCTURED_DATA_BUDGET_MS;
});
afterEach(() => vi.restoreAllMocks());

describe("gatherStructuredData", () => {
  it("market happy path builds sources and exhibits", async () => {
    vi.mocked(findNaics).mockResolvedValue([{ code: "561710", label: "Exterminating" }]);
    llm.mockResolvedValue('{"naics":"561710","tickers":["ROL","TERM","abc"]}');
    vi.mocked(getSizeProfile).mockResolvedValue(SIZE);
    vi.mocked(getCompsFinancials).mockResolvedValue([comp("ROL", 8, 25), comp("ABM", 5, 6), comp("CTAS", 9, 24)]);
    const r = await gatherStructuredData({ mode: "market", subject: "pest control" });
    expect(getCompsFinancials).toHaveBeenCalledWith(["ROL", "TERM", "ABC"]);
    expect(r.sources).toHaveLength(4);
    expect(r.exhibits).toHaveLength(3);
    expect(r.exhibits[0]).toContain("[[src:census-cbp:561710]]");
    expect(r.exhibits[1]).toContain("scatter".slice(0, 0) + "text");
    expect(r.exhibits.every((e) => e.startsWith("```vega-lite"))).toBe(true);
  });

  it("falls back to margin bars with fewer than 3 points", async () => {
    vi.mocked(findNaics).mockResolvedValue([{ code: "561710", label: "x" }]);
    llm.mockResolvedValue('{"naics":"561710","tickers":["ROL"]}');
    vi.mocked(getSizeProfile).mockResolvedValue(null);
    vi.mocked(getCompsFinancials).mockResolvedValue([comp("ROL", 8, 25)]);
    const r = await gatherStructuredData({ mode: "market", subject: "pest" });
    expect(r.exhibits[0]).toContain('"mark": "bar"');
  });

  it("ignores a NAICS code outside the candidates", async () => {
    vi.mocked(findNaics).mockResolvedValue([{ code: "561710", label: "x" }]);
    llm.mockResolvedValue('{"naics":"999999","tickers":[]}');
    const r = await gatherStructuredData({ mode: "market", subject: "pest" });
    expect(getSizeProfile).not.toHaveBeenCalled();
    expect(r).toEqual({ sources: [], exhibits: [] });
  });

  it("private company returns empty", async () => {
    vi.mocked(resolveCompany).mockResolvedValue({ company: null, candidates: [] });
    const r = await gatherStructuredData({ mode: "company", subject: "Acme Private LLC" });
    expect(r).toEqual({ sources: [], exhibits: [] });
    expect(getCompanyFinancials).not.toHaveBeenCalled();
  });

  it("public company returns financials", async () => {
    vi.mocked(resolveCompany).mockResolvedValue({ company: comp("ROL", 8, 25).company, candidates: [] });
    vi.mocked(getCompanyFinancials).mockResolvedValue(comp("ROL", 8, 25));
    vi.mocked(findNaics).mockResolvedValue([]);
    llm.mockResolvedValue('{"industry":"pest control"}');
    const r = await gatherStructuredData({ mode: "company", subject: "Rollins" });
    expect(r.sources).toHaveLength(1);
    expect(r.exhibits.length).toBeGreaterThan(0);
  });

  it("returns empty on timeout", async () => {
    process.env.ATLAS_STRUCTURED_DATA_BUDGET_MS = "30";
    vi.mocked(findNaics).mockReturnValue(new Promise(() => {}));
    const r = await gatherStructuredData({ mode: "market", subject: "pest" });
    expect(r).toEqual({ sources: [], exhibits: [] });
  });

  it("returns empty without keys and never throws", async () => {
    delete process.env.CENSUS_API_KEY;
    delete process.env.SEC_USER_AGENT;
    expect(await gatherStructuredData({ mode: "market", subject: "x" })).toEqual({ sources: [], exhibits: [] });
    process.env.CENSUS_API_KEY = "k";
    vi.mocked(findNaics).mockRejectedValue(new Error("boom"));
    expect(await gatherStructuredData({ mode: "market", subject: "x" })).toEqual({ sources: [], exhibits: [] });
  });
});

describe("resolveExhibitCitations", () => {
  it("swaps tokens for ranked numbers and drops missing sources", () => {
    const ex = ['{"title":"A [[src:sec-xbrl:ROL]][[src:sec-xbrl:ABM]][[src:census-cbp:561710]]"}'];
    const ranked = [src("web", "w", "u"), SIZE.source, comp("ROL", 1, 1).source];
    expect(resolveExhibitCitations(ex, ranked)[0]).toBe('{"title":"A [2][3]"}');
  });
});
