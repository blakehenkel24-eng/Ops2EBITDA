import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getCompanyFinancials, getCompsFinancials, resetSecCaches, resolveCompany } from "./sec-xbrl";

const TICKERS = {
  "0": { cik_str: 320193, ticker: "AAPL", title: "Apple Inc." },
  "1": { cik_str: 1018724, ticker: "AMZN", title: "AMAZON COM INC" },
  "2": { cik_str: 111, ticker: "ABCA", title: "Acme Holdings Inc" },
  "3": { cik_str: 222, ticker: "ABCB", title: "Acme Partners Corp" },
};

function fact(start: string, end: string, val: number, filed = "2024-01-01", form = "10-K", fp = "FY") {
  return { start, end, val, form, fp, filed };
}
function yearFacts(base: number) {
  // five annual values (growing 10%/yr) plus a quarterly value that must be ignored
  const rows = [];
  for (let i = 0; i < 6; i++) {
    const y = 2019 + i;
    rows.push(fact(`${y}-01-01`, `${y}-12-31`, base * Math.pow(1.1, i)));
  }
  rows.push(fact("2024-10-01", "2024-12-31", 999));
  return rows;
}
const FACTS = {
  facts: {
    "us-gaap": {
      Revenues: { units: { USD: yearFacts(1000).slice(0, 2) } },
      RevenueFromContractWithCustomerExcludingAssessedTax: { units: { USD: yearFacts(1000).slice(2) } },
      GrossProfit: { units: { USD: yearFacts(400) } },
      OperatingIncomeLoss: { units: { USD: yearFacts(200) } },
      NetIncomeLoss: { units: { USD: yearFacts(100) } },
      DepreciationDepletionAndAmortization: { units: { USD: yearFacts(50) } },
    },
  },
};

function mockFetch(handlers: Record<string, unknown>) {
  const fn = vi.fn(async (url: string | URL) => {
    const u = String(url);
    const key = Object.keys(handlers).find((k) => u.includes(k));
    if (!key) return new Response("nope", { status: 404 });
    return new Response(JSON.stringify(handlers[key]), { status: 200 });
  });
  vi.stubGlobal("fetch", fn);
  return fn;
}

describe("sec-xbrl", () => {
  beforeEach(() => resetSecCaches());
  afterEach(() => vi.unstubAllGlobals());

  it("resolves tickers and names, and refuses ambiguous names", async () => {
    mockFetch({ company_tickers: TICKERS });
    expect((await resolveCompany("aapl")).company?.cik).toBe("0000320193");
    expect((await resolveCompany("Apple")).company?.name).toBe("Apple Inc.");
    const amb = await resolveCompany("Acme");
    expect(amb.company).toBeNull();
    expect(amb.candidates.map((c) => c.cik).sort()).toEqual(["0000000111", "0000000222"]);
  });

  it("builds a 5-year series, margins, EBITDA approximation, CAGR and a registry source", async () => {
    const fn = mockFetch({ company_tickers: TICKERS, "companyfacts/CIK0000320193.json": FACTS });
    const r = await getCompanyFinancials("AAPL");
    expect(r?.financials?.years).toHaveLength(5);
    const years = r!.financials!.years;
    expect(years[0].fiscalYear).toBe(2020);
    expect(years[4].fiscalYear).toBe(2024);
    expect(years[4].revenue).toBeCloseTo(1000 * Math.pow(1.1, 5), 3); // quarterly 999 ignored, concepts merged
    expect(years[4].grossMarginPct).toBe(40);
    expect(years[4].operatingMarginPct).toBe(20);
    expect(years[4].ebitdaApprox).toBeCloseTo(250 * Math.pow(1.1, 5) / 1, 3);
    expect(r!.financials!.revenueCagrPct).toBe(10);
    expect(r!.source).toMatchObject({ type: "registry", signal: "sec-xbrl" });
    expect(r!.source!.url).toContain("CIK=0000320193");
    expect(r!.source!.snippet).toContain("approx");
    const headers = (fn.mock.calls[0] as unknown as [string, RequestInit])[1].headers as Record<string, string>;
    expect(headers["User-Agent"]).toBeTruthy();
  });

  it("returns candidates, not a pick, for ambiguous names", async () => {
    mockFetch({ company_tickers: TICKERS });
    const r = await getCompanyFinancials("Acme");
    expect(r?.company).toBeNull();
    expect(r?.financials).toBeNull();
    expect(r?.candidates).toHaveLength(2);
  });

  it("returns null on failures and never throws", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("boom"); }));
    expect(await getCompanyFinancials("AAPL")).toBeNull();
    resetSecCaches();
    mockFetch({ company_tickers: TICKERS });
    expect(await getCompanyFinancials("AAPL")).toBeNull(); // facts 404
    expect(await getCompanyFinancials("")).toBeNull();
  });

  it("getCompsFinancials omits failures and throttles requests", async () => {
    mockFetch({ company_tickers: TICKERS, "companyfacts/CIK0000320193.json": FACTS });
    const t0 = Date.now();
    const r = await getCompsFinancials(["AAPL", "ZZZZ unknown co"]);
    expect(r).toHaveLength(1);
    expect(Date.now() - t0).toBeGreaterThanOrEqual(100); // >=3 requests spaced out
  });
});
