import { afterEach, expect, test, vi } from "vitest";
import { parsePlannedQueries, planQueries } from "./query-planner";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  delete process.env.OPENROUTER_API_KEY;
});

test("parsePlannedQueries extracts, trims and de-duplicates a JSON array", () => {
  const raw = 'Here you go:\n["commercial pest control market size", "  commercial pest control market size ", "x", 42, "pest control EBITDA multiples private equity"]';

  expect(parsePlannedQueries(raw)).toEqual([
    "commercial pest control market size",
    "pest control EBITDA multiples private equity",
  ]);
});

test("parsePlannedQueries returns [] for malformed output", () => {
  expect(parsePlannedQueries("no json here")).toEqual([]);
  expect(parsePlannedQueries("[not valid json]")).toEqual([]);
});

test("planQueries falls back to templates when the planner call fails", async () => {
  process.env.OPENROUTER_API_KEY = "test-key";
  vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 500 })));

  const { queries, planned } = await planQueries("market", "industrial sanitation");

  expect(planned).toBe(false);
  expect(queries.length).toBeGreaterThanOrEqual(14);
});

test("planQueries uses planner output when it returns enough queries", async () => {
  process.env.OPENROUTER_API_KEY = "test-key";
  const planned = Array.from({ length: 10 }, (_v, i) => `industrial sanitation query number ${i + 1}`);
  vi.stubGlobal(
    "fetch",
    vi.fn(async () =>
      Response.json({ choices: [{ message: { content: JSON.stringify(planned) } }] })
    )
  );

  const result = await planQueries("market", "industrial sanitation");

  expect(result.planned).toBe(true);
  expect(result.queries).toEqual(planned);
});
