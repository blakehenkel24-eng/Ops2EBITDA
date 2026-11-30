import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "./route";
import { parseFeedback, recentFeedback } from "./feedback-store";

const post = (body: unknown) =>
  POST(new Request("http://localhost/api/atlas/feedback", { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body) }));

describe("feedback route", () => {
  const env = { ...process.env };

  beforeEach(() => {
    (globalThis as { __bridgeiqFeedback?: unknown }).__bridgeiqFeedback = undefined;
    (globalThis as { __bridgeiqFeedbackTable?: unknown }).__bridgeiqFeedbackTable = undefined;
    delete process.env.SUPABASE_URL;
    delete process.env.SUPABASE_SERVICE_KEY;
  });

  afterEach(() => {
    process.env = { ...env };
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("rejects bad JSON, a missing verdict and unknown reasons", async () => {
    expect((await post("{")).status).toBe(400);
    expect((await post({ reasons: [] })).status).toBe(400);
    const res = await post({ verdict: "down", reasons: ["rude"] });
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/wrong_number/);
  });

  it("stores in memory when Supabase is not configured", async () => {
    const res = await post({ verdict: "down", reasons: ["weak_source", "weak_source"], note: "  [4] is a forum ", kind: "report", mode: "company", subject: "Anticimex" });
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ ok: true, stored: "memory" });
    const [row] = recentFeedback();
    expect(row).toMatchObject({ verdict: "down", reasons: ["weak_source"], note: "[4] is a forum", kind: "report", mode: "company", subject: "Anticimex" });
  });

  it("inserts into atlas_feedback when the table is there", async () => {
    process.env.SUPABASE_URL = "https://example.supabase.co";
    process.env.SUPABASE_SERVICE_KEY = "service";
    const fetchMock = vi.fn(async () => new Response(null, { status: 201 }));
    vi.stubGlobal("fetch", fetchMock);
    const res = await post({ verdict: "up", kind: "chat" });
    expect(await res.json()).toEqual({ ok: true, stored: "table" });
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://example.supabase.co/rest/v1/atlas_feedback");
    expect(JSON.parse(init.body as string)).toMatchObject({ verdict: "up", kind: "chat", reasons: [] });
  });

  it("falls back to memory when the table is missing, and stops asking for a while", async () => {
    process.env.SUPABASE_URL = "https://example.supabase.co";
    process.env.SUPABASE_SERVICE_KEY = "service";
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const fetchMock = vi.fn(async () => new Response("{}", { status: 404 }));
    vi.stubGlobal("fetch", fetchMock);
    expect(await (await post({ verdict: "up" })).json()).toEqual({ ok: true, stored: "memory" });
    expect(await (await post({ verdict: "up" })).json()).toEqual({ ok: true, stored: "memory" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(recentFeedback()).toHaveLength(2);
  });
});

describe("parseFeedback", () => {
  it("clips long text and drops malformed optional fields", () => {
    const parsed = parseFeedback({ verdict: "down", note: "x".repeat(2000), mode: "sector", runId: "../etc", kind: "weird" }, 5);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.record.note).toHaveLength(1000);
    expect(parsed.record).toMatchObject({ mode: null, runId: null, kind: "chat", reasons: [], createdAt: 5 });
  });
});
