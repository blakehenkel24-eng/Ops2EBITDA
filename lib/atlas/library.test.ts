import { afterEach, expect, test, vi } from "vitest";
import { buildLibraryContext, buildReportLibraryQuery, rerankByTags, searchOperatingLibrary } from "./library";

const ENV_KEYS = ["OPENROUTER_API_KEY", "SUPABASE_URL", "SUPABASE_SERVICE_KEY"] as const;

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  for (const key of ENV_KEYS) delete process.env[key];
});

function configure() {
  process.env.OPENROUTER_API_KEY = "or-key";
  process.env.SUPABASE_URL = "https://example.supabase.co";
  process.env.SUPABASE_SERVICE_KEY = "sb-key";
}

test("searchOperatingLibrary embeds through OpenRouter and queries Supabase with that vector", async () => {
  configure();
  const chunk = { id: "1", source_title: "Book", location: "ch1", text: "Route density lifts margin.", similarity: 0.8 };
  const fetchMock = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const url = input.toString();
    if (url.includes("openrouter.ai/api/v1/embeddings")) {
      expect(JSON.parse(String(init?.body)).model).toBe("openai/text-embedding-3-small");
      return Response.json({ data: [{ embedding: [0.1, 0.2, 0.3] }] });
    }
    expect(url).toContain("/rest/v1/rpc/match_operating_chunks");
    expect(JSON.parse(String(init?.body)).query_embedding).toEqual([0.1, 0.2, 0.3]);
    return Response.json([chunk]);
  });
  vi.stubGlobal("fetch", fetchMock);

  expect(await searchOperatingLibrary("route density", 3)).toEqual([chunk]);
  expect(fetchMock).toHaveBeenCalledTimes(2);
});

test("searchOperatingLibrary returns no chunks when unconfigured or when a service fails", async () => {
  const fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
  expect(await searchOperatingLibrary("anything")).toEqual([]);
  expect(fetchMock).not.toHaveBeenCalled();

  configure();
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 500 })));
  expect(await searchOperatingLibrary("anything")).toEqual([]);

  vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("network down"); }));
  expect(await searchOperatingLibrary("anything")).toEqual([]);
  expect(warn).toHaveBeenCalledTimes(2);
});

test("an outage warns visibly when configured, but stays silent when unconfigured", async () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.stubGlobal("fetch", vi.fn());
  await searchOperatingLibrary("anything");
  expect(warn).not.toHaveBeenCalled();

  configure();
  vi.stubGlobal("fetch", vi.fn(async (input: string | URL | Request) =>
    input.toString().includes("openrouter.ai")
      ? Response.json({ data: [{ embedding: [0.1] }] })
      : new Response("paused", { status: 503 })
  ));
  expect(await searchOperatingLibrary("anything")).toEqual([]);
  expect(String(warn.mock.calls[0][0])).toContain("HTTP 503");
});

test("preferred tags over-fetch and rerank client-side, keeping the default call shape unchanged", async () => {
  configure();
  const mk = (id: string, similarity: number, primary_tags: string[]) => ({ id, source_title: "B", location: "", text: id, similarity, primary_tags });
  const rows = [mk("a", 0.6, ["strategy"]), mk("b", 0.58, ["pricing"]), mk("c", 0.5, ["pricing", "procurement"])];
  const bodies: Record<string, unknown>[] = [];
  vi.stubGlobal("fetch", vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    if (input.toString().includes("openrouter.ai")) return Response.json({ data: [{ embedding: [0.1] }] });
    bodies.push(JSON.parse(String(init?.body)));
    return Response.json(rows);
  }));

  const tagged = await searchOperatingLibrary("pricing power", 2, { preferredTags: ["pricing", "procurement"] });
  expect(tagged.map((c) => c.id)).toEqual(["b", "c"]);
  expect(bodies[0].match_count).toBe(8);

  const plain = await searchOperatingLibrary("pricing power", 2);
  expect(plain).toEqual(rows);
  expect(bodies[1].match_count).toBe(2);
});

test("rerankByTags leaves similarity order alone when rows carry no tags", () => {
  const rows = [
    { id: "a", source_title: "B", location: "", text: "a", similarity: 0.6 },
    { id: "b", source_title: "B", location: "", text: "b", similarity: 0.5 },
  ];
  expect(rerankByTags(rows, ["pricing"], 1).map((c) => c.id)).toEqual(["a"]);
});

test("buildLibraryContext is empty without chunks and hides source details otherwise", () => {
  expect(buildLibraryContext([])).toBe("");
  const context = buildLibraryContext([{ id: "1", source_title: "Secret Book", location: "p1", text: "Idea.", similarity: 0.9 }]);
  expect(context).toContain("Idea.");
  expect(context).not.toContain("Secret Book");
});

test("report library queries frame the subject as an operating question", () => {
  expect(buildReportLibraryQuery("market", "pest control")).toContain("pest control operating improvements");
  expect(buildReportLibraryQuery("company", "Acme")).toContain("private equity owner");
});
