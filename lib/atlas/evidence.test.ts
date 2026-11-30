import { afterEach, expect, test, vi } from "vitest";
import {
  appendNewSources,
  buildFactLedger,
  findThinSections,
  formatLedger,
  groundFacts,
  mapWithConcurrency,
  parseExtractedFacts,
  planGapQueries,
  untilAborted,
  type EvidenceFact,
} from "./evidence";
import type { ResearchSource } from "./types";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  delete process.env.OPENROUTER_API_KEY;
});

const SECTIONS = ["Market Definition", "Competitive Landscape", "M&A and Sponsor Activity"];

function source(rank: number, overrides: Partial<ResearchSource> = {}): ResearchSource {
  return {
    title: `Source ${rank}`,
    url: `https://example.com/${rank}`,
    type: "tavily",
    signal: "context",
    snippet: "The US commercial pest control market reached $9.4 billion in 2024, growing 5% a year.",
    query: "pest control market size",
    rank,
    score: 50,
    ...overrides,
  };
}

function fact(overrides: Partial<EvidenceFact>): EvidenceFact {
  return {
    claim: "Claim",
    quote: "a quote from the source",
    section: "Market Definition",
    source: 1,
    ...overrides,
  };
}

function chatResponse(content: string) {
  return Response.json({ choices: [{ message: { content } }] });
}

test("parseExtractedFacts reads the facts object, matches sections loosely, and drops invalid items", () => {
  const raw = `Sure:\n${JSON.stringify({
    facts: [
      { claim: "Market is $9.4B", value: 9.4, unit: "$bn", period: "2024", quote: "reached $9.4 billion in 2024", section: "market definition" },
      { claim: "No quote", section: "Market Definition" },
      { claim: "Bad section", quote: "something said here", section: "Weather" },
    ],
  })}`;

  expect(parseExtractedFacts(raw, SECTIONS, 7)).toEqual([
    {
      claim: "Market is $9.4B",
      value: "9.4",
      unit: "$bn",
      period: "2024",
      quote: "reached $9.4 billion in 2024",
      section: "Market Definition",
      source: 7,
    },
  ]);
  expect(parseExtractedFacts("not json", SECTIONS, 1)).toEqual([]);
});

test("groundFacts keeps only quotes found verbatim after whitespace, case and quote normalization", () => {
  const text = "Rollins said “pricing  remains strong”.\nThe market reached $9.4 billion in 2024.";
  const kept = groundFacts(
    [
      fact({ quote: 'Rollins said "Pricing remains strong"' }),
      fact({ quote: "The MARKET reached $9.4 billion\n in 2024" }),
      fact({ quote: "The market reached $10 billion in 2024" }),
      fact({ quote: "market" }),
    ],
    text
  );
  expect(kept.map((f) => f.quote)).toEqual([
    'Rollins said "Pricing remains strong"',
    "The MARKET reached $9.4 billion\n in 2024",
  ]);
});

test("buildFactLedger grounds facts, keeps source ranks, and survives failed extractions", async () => {
  process.env.OPENROUTER_API_KEY = "test-key";
  let calls = 0;
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => {
      calls += 1;
      if (calls === 2) return new Response("{}", { status: 500 });
      return chatResponse(
        JSON.stringify({
          facts: [
            { claim: "Market size", quote: "market reached $9.4 billion in 2024", section: "Market Definition" },
            { claim: "Invented", quote: "market reached $12 billion in 2025", section: "Market Definition" },
          ],
        })
      );
    })
  );

  const facts = await buildFactLedger([source(1), source(2), source(3), source(4, { type: "placeholder" })], {
    mode: "market",
    subject: "pest control",
    sections: SECTIONS,
    concurrency: 1,
  });

  expect(calls).toBe(3);
  expect(facts.map((f) => f.source)).toEqual([1, 3]);
  expect(facts.every((f) => f.claim === "Market size")).toBe(true);
});

test("buildFactLedger returns [] when every extraction fails", async () => {
  process.env.OPENROUTER_API_KEY = "test-key";
  vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("network down"); }));
  await expect(
    buildFactLedger([source(1), source(2)], { mode: "market", subject: "x", sections: SECTIONS })
  ).resolves.toEqual([]);
});

test("formatLedger groups by section in order, best rank first, and caps each section", () => {
  const ledger = formatLedger(
    [
      fact({ claim: "Later source", source: 5, section: "Competitive Landscape" }),
      fact({ claim: "Size", value: "9.4", unit: "$bn", period: "2024", source: 2 }),
      fact({ claim: "Earlier source", source: 1, section: "Competitive Landscape" }),
      fact({ claim: "Dropped by cap", source: 9, section: "Competitive Landscape" }),
    ],
    SECTIONS,
    2
  );
  expect(ledger).toBe(
    [
      "### Market Definition",
      '- Size (9.4 $bn, 2024) [2] | "a quote from the source"',
      "",
      "### Competitive Landscape",
      '- Earlier source [1] | "a quote from the source"',
      '- Later source [5] | "a quote from the source"',
    ].join("\n")
  );
  expect(formatLedger([], SECTIONS)).toBe("");
});

test("findThinSections lists sections under the fact threshold", () => {
  const facts = [fact({}), fact({}), fact({ section: "Competitive Landscape" })];
  expect(findThinSections(facts, SECTIONS, 2)).toEqual(["Competitive Landscape", "M&A and Sponsor Activity"]);
});

test("appendNewSources skips known sources and numbers new ones after the highest rank", () => {
  const existing = [source(1), source(2), source(5)];
  const added = appendNewSources(existing, [
    source(1, { rank: 1 }),
    source(9, { url: "https://new.com/a", rank: 1 }),
    source(9, { url: "https://NEW.com/a ", rank: 2 }),
    source(9, { url: "https://new.com/b", rank: 3 }),
  ]);
  expect(added.map((s) => [s.url, s.rank])).toEqual([
    ["https://new.com/a", 6],
    ["https://new.com/b", 7],
  ]);
});

test("planGapQueries caps at two per thin section and drops queries already run", async () => {
  process.env.OPENROUTER_API_KEY = "test-key";
  vi.stubGlobal(
    "fetch",
    vi.fn(async () =>
      chatResponse(
        JSON.stringify([
          "pest control market size",
          "pest control add-on acquisitions 2024",
          "pest control sponsor-backed platforms",
          "pest control PE exits",
        ])
      )
    )
  );
  const queries = await planGapQueries({
    mode: "market",
    subject: "pest control",
    thinSections: ["M&A and Sponsor Activity"],
    existingQueries: ["Pest control market size"],
    maxQueries: 8,
  });
  expect(queries).toEqual(["pest control add-on acquisitions 2024", "pest control sponsor-backed platforms"]);
});

test("planGapQueries returns [] when the planner fails", async () => {
  process.env.OPENROUTER_API_KEY = "test-key";
  vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 500 })));
  await expect(
    planGapQueries({ mode: "market", subject: "x", thinSections: ["Value Chain"], existingQueries: [], maxQueries: 8 })
  ).resolves.toEqual([]);
});

test("mapWithConcurrency keeps order and never exceeds the limit", async () => {
  let active = 0;
  let peak = 0;
  const results = await mapWithConcurrency([30, 10, 20, 5, 15], 2, async (ms) => {
    active += 1;
    peak = Math.max(peak, active);
    await new Promise((r) => setTimeout(r, ms));
    active -= 1;
    return ms * 2;
  });
  expect(results).toEqual([60, 20, 40, 10, 30]);
  expect(peak).toBe(2);
});

test("untilAborted resolves with the fallback when the signal fires first", async () => {
  const controller = new AbortController();
  const pending = untilAborted(new Promise<string>(() => {}), controller.signal, "fallback");
  controller.abort();
  await expect(pending).resolves.toBe("fallback");
  await expect(untilAborted(Promise.reject(new Error("x")), new AbortController().signal, 0)).resolves.toBe(0);
});
