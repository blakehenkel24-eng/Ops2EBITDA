import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRun } from "./research-run";
import { fromRow, getRunRecord, listRunRecords, recordRunEvents, saveRun, toRow } from "./research-run-store";

const seed = (id: string) => ({ id, mode: "company" as const, subject: "Acme", dealId: null, createdAt: 1_000 });

describe("research run store", () => {
  const env = { ...process.env };

  beforeEach(() => {
    (globalThis as { __bridgeiqRuns?: unknown }).__bridgeiqRuns = undefined;
    (globalThis as { __bridgeiqRunTable?: unknown }).__bridgeiqRunTable = undefined;
  });

  afterEach(() => {
    process.env = { ...env };
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("works in memory when Supabase is not configured", async () => {
    delete process.env.SUPABASE_URL;
    delete process.env.SUPABASE_SERVICE_KEY;
    const run = await recordRunEvents(seed("wrun_mem1"), [
      { type: "stage", stage: "search_plan", label: "x", status: "active", at: 2_000 },
    ]);
    expect(run.status).toBe("running");
    expect((await getRunRecord("wrun_mem1"))?.stages).toHaveLength(1);
    expect((await listRunRecords()).map((r) => r.id)).toEqual(["wrun_mem1"]);
  });

  it("does not overwrite a fuller snapshot when asked to save only if missing", async () => {
    delete process.env.SUPABASE_URL;
    await recordRunEvents(seed("wrun_mem2"), [{ type: "status", status: "running", at: 2_000 }]);
    await saveRun(createRun(seed("wrun_mem2")), { onlyIfMissing: true });
    expect((await getRunRecord("wrun_mem2"))?.status).toBe("running");
  });

  it("falls back to memory when the table is missing, and stops asking for a while", async () => {
    process.env.SUPABASE_URL = "https://example.supabase.co";
    process.env.SUPABASE_SERVICE_KEY = "test-key";
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const fetchMock = vi.fn(async () => new Response('{"code":"PGRST205"}', { status: 404 }));
    vi.stubGlobal("fetch", fetchMock);

    await saveRun(createRun(seed("wrun_sb1")));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect((await getRunRecord("wrun_sb1"))?.subject).toBe("Acme");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("upserts rows to Supabase when the table exists", async () => {
    process.env.SUPABASE_URL = "https://example.supabase.co";
    process.env.SUPABASE_SERVICE_KEY = "test-key";
    const fetchMock = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>(async () => new Response(null, { status: 201 }));
    vi.stubGlobal("fetch", fetchMock);

    await saveRun(createRun(seed("wrun_sb2")));
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://example.supabase.co/rest/v1/atlas_research_runs?on_conflict=id");
    expect((init?.headers as Record<string, string>).Prefer).toContain("resolution=merge-duplicates");
    expect(JSON.parse(String(init?.body))).toMatchObject({ id: "wrun_sb2", subject: "Acme", status: "queued" });
  });

  it("round-trips a snapshot through a row", () => {
    const run = { ...createRun(seed("wrun_row")), status: "done" as const, memo: "# Memo", updatedAt: 5_000 };
    expect(fromRow(toRow(run))).toEqual(run);
  });
});
