import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { findNaics, getSizeProfile, resetCensusCaches } from "./census-cbp";

const LABELS = [
  '"NAICS","DESCRIPTION"',
  '"------","Total for all sectors"',
  '"54----","Professional, Scientific, and Technical Services"',
  '"5416//","Management, Scientific, and Technical Consulting Services"',
  '"541611","Administrative Management and General Management Consulting Services"',
  '"541330","Engineering Services"',
  '"238220","Plumbing, Heating, and Air-Conditioning Contractors"',
].join("\n");

const VARS = { variables: { NAICS2017: {}, EMPSZES: {} } };
const head = ["ESTAB", "EMP", "PAYANN", "EMPSZES", "EMPSZES_LABEL", "us"];
const SIZE = [
  head,
  ["1000", "20000", "1500000", "001", "All establishments", "1"],
  ["500", "1000", "50000", "210", "Establishments with fewer than 5 employees", "1"],
  ["200", "1500", "80000", "220", "Establishments with 5 to 9 employees", "1"],
  ["100", "1500", "90000", "230", "Establishments with 10 to 19 employees", "1"],
  ["200", "16000", "1280000", "241", "Establishments with 20 to 49 employees", "1"],
];
const PRIOR = [["ESTAB", "EMPSZES", "us"], ["800", "001", "1"]];

function mock(opts: { missingKey?: boolean } = {}) {
  const fn = vi.fn(async (url: string | URL) => {
    const u = String(url);
    if (u.endsWith(".txt")) return new Response(LABELS, { status: 200 });
    if (u.includes("variables.json") && !/\/(2023|2018)\/cbp/.test(u)) return new Response("nf", { status: 404 });
    if (u.includes("variables.json")) return new Response(JSON.stringify(VARS), { status: 200 });
    if (opts.missingKey) return new Response("<html>Missing Key</html>", { status: 200 });
    if (u.includes("/2018/cbp?")) return new Response(JSON.stringify(PRIOR), { status: 200 });
    if (u.includes("/2023/cbp?")) return new Response(JSON.stringify(SIZE), { status: 200 });
    return new Response("nf", { status: 404 });
  });
  vi.stubGlobal("fetch", fn);
  return fn;
}

describe("census-cbp", () => {
  beforeEach(() => resetCensusCaches());
  afterEach(() => {
    vi.unstubAllGlobals();
    delete process.env.CENSUS_API_KEY;
  });

  it("finds NAICS candidates (4/6 digit only) by keyword and caches the label list", async () => {
    const fn = mock();
    const r = await findNaics("management consulting");
    expect(r.map((c) => c.code)).toContain("541611");
    expect(r.every((c) => c.code.length === 4 || c.code.length === 6)).toBe(true);
    await findNaics("plumbing");
    expect(fn.mock.calls.filter((c) => String(c[0]).endsWith(".txt"))).toHaveLength(1);
  });

  it("builds the size profile with shares, change vs 5 years earlier and a registry source", async () => {
    process.env.CENSUS_API_KEY = "TESTKEY";
    const fn = mock();
    const r = await getSizeProfile("5416");
    expect(r).not.toBeNull();
    const p = r!.profile;
    expect(p.year).toBe(2023);
    expect(p.totalEstablishments).toBe(1000);
    expect(p.shareUnder10Pct).toBe(70);
    expect(p.shareUnder20Pct).toBe(80);
    expect(p.priorYear).toBe(2018);
    expect(p.establishmentChangePct).toBe(25);
    expect(r!.chartRows).toHaveLength(4);
    expect(r!.source).toMatchObject({ type: "registry", signal: "census-cbp" });
    expect(r!.source.snippet).toMatch(/establishments.*not firms/i);
    expect(r!.source.url).not.toContain("TESTKEY");
    expect(fn.mock.calls.some((c) => String(c[0]).includes("key=TESTKEY"))).toBe(true);
  });

  it("returns null when the API rejects (missing key) or input is invalid", async () => {
    mock({ missingKey: true });
    expect(await getSizeProfile("5416")).toBeNull();
    expect(await getSizeProfile("x")).toBeNull();
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("down"); }));
    resetCensusCaches();
    expect(await getSizeProfile("5416")).toBeNull();
    expect(await findNaics("consulting")).toEqual([]);
  });
});
