import { describe, expect, it } from "vitest";
import {
  applyRunEvent,
  createRun,
  defaultPlan,
  estimateRemaining,
  formatCounts,
  formatElapsed,
  formatEta,
  isRunId,
  progressFraction,
  stageTimeline,
  toLegacyChunk,
  type RunEvent,
} from "./research-run";

const base = () => createRun({ id: "wrun_test01", mode: "market", subject: "US HVAC services", createdAt: 0 });
const fold = (events: RunEvent[]) => events.reduce(applyRunEvent, base());

describe("applyRunEvent", () => {
  it("tracks stages with timestamps and counts", () => {
    const run = fold([
      { type: "status", status: "running", plan: defaultPlan(true), at: 1 },
      { type: "stage", stage: "search_plan", label: "Building search plan", status: "active", at: 1_000 },
      { type: "stage", stage: "search_plan", label: "12 targeted queries", status: "done", at: 4_000 },
      { type: "stage", stage: "fact_ledger", label: "214 verified facts", status: "done", at: 9_000, counts: { facts: 214 } },
    ]);
    expect(run.status).toBe("running");
    expect(run.stages[0]).toMatchObject({ id: "search_plan", label: "12 targeted queries", status: "done", startedAt: 1_000, endedAt: 4_000 });
    expect(run.counts.facts).toBe(214);
    expect(run.updatedAt).toBe(9_000);
  });

  it("is idempotent under replayed or late events", () => {
    const events: RunEvent[] = [
      { type: "stage", stage: "evidence", label: "Writing", status: "active", at: 1 },
      { type: "stage", stage: "evidence", label: "Memo written", status: "done", at: 5 },
      // A retried step re-announces the stage after it finished.
      { type: "stage", stage: "evidence", label: "Writing", status: "active", at: 6 },
    ];
    const run = fold(events);
    expect(run.stages).toHaveLength(1);
    expect(run.stages[0]).toMatchObject({ status: "done", label: "Memo written", endedAt: 5 });
  });

  it("keeps the fullest draft when parallel groups land out of order", () => {
    const run = fold([
      { type: "draft", markdown: "judgment + 2 groups", parts: ["judgment", "body-1", "body-2"], at: 3 },
      { type: "draft", markdown: "judgment + 1 group", parts: ["judgment", "body-1"], at: 4 },
    ]);
    expect(run.draft).toBe("judgment + 2 groups");
  });

  it("does not reopen a finished run, and closes active stages on cancel", () => {
    let run = fold([
      { type: "stage", stage: "fact_ledger", label: "Extracting", status: "active", at: 1 },
      { type: "status", status: "canceled", at: 2 },
    ]);
    expect(run.status).toBe("canceled");
    expect(run.stages[0].status).toBe("done");
    run = applyRunEvent(run, { type: "status", status: "running", at: 3 });
    expect(run.status).toBe("canceled");
  });

  it("records sources and the final memo", () => {
    const run = fold([
      { type: "sources", sources: [{ title: "A", url: "https://a", type: "web", signal: "", rank: 1, score: 1 }], at: 1 },
      { type: "memo", markdown: "# Memo", at: 2 },
      { type: "status", status: "done", at: 3 },
    ]);
    expect(run.counts.sources).toBe(1);
    expect(run.memo).toBe("# Memo");
    expect(run.draft).toBe("# Memo");
    expect(run.status).toBe("done");
  });
});

describe("timeline and ETA", () => {
  it("marks planned stages pending, and ones overtaken as skipped", () => {
    const run = fold([
      { type: "status", status: "running", plan: ["search_plan", "gap_filling", "judgment"], at: 0 },
      { type: "stage", stage: "search_plan", label: "x", status: "done", at: 1 },
      { type: "stage", stage: "judgment", label: "Forming", status: "active", at: 2 },
    ]);
    expect(stageTimeline(run).map((s) => s.status)).toEqual(["done", "skipped", "active"]);
  });

  it("gives a shrinking range and flags an overdue stage", () => {
    const run = fold([
      { type: "status", status: "running", plan: ["judgment", "evidence"], at: 0 },
      { type: "stage", stage: "judgment", label: "Forming", status: "active", at: 0 },
    ]);
    const early = estimateRemaining(run, 1_000)!;
    const later = estimateRemaining(run, 20_000)!;
    expect(early.lowMs).toBeGreaterThan(later.lowMs);
    expect(early.highMs).toBeGreaterThan(later.highMs);
    expect(estimateRemaining(run, 200_000)!.overdue).toBe(true);
    expect(estimateRemaining({ ...run, status: "done" }, 0)).toBeNull();
  });

  it("formats an honest range", () => {
    expect(formatEta({ lowMs: 100_000, highMs: 250_000, overdue: false })).toBe("About 1–5 min left");
    expect(formatEta({ lowMs: 0, highMs: 40_000, overdue: false })).toBe("Under a minute left");
    expect(formatEta({ lowMs: 0, highMs: 5_000, overdue: true })).toMatch(/longer than usual/);
    expect(formatEta(null)).toBe("");
  });

  it("moves the bar by typical stage weight and never reaches 100% before done", () => {
    const run = fold([
      { type: "status", status: "running", plan: defaultPlan(true), at: 0 },
      { type: "stage", stage: "search_plan", label: "x", status: "done", at: 1 },
    ]);
    const f = progressFraction(run, 10);
    expect(f).toBeGreaterThan(0);
    expect(f).toBeLessThan(0.1);
    expect(progressFraction({ ...run, status: "done" }, 10)).toBe(1);
  });
});

describe("formatting", () => {
  it("formats counts and elapsed time", () => {
    expect(formatCounts({ sources: 52, facts: 214, gapsFilled: 3 })).toBe("52 sources, 214 facts, 3 gaps filled");
    expect(formatCounts({ candidates: 1 })).toBe("1 candidate");
    expect(formatElapsed(134_000)).toBe("2:14");
  });

  it("validates run ids", () => {
    expect(isRunId("wrun_01KABCDEF")).toBe(true);
    expect(isRunId("../etc")).toBe(false);
    expect(isRunId(null)).toBe(false);
  });
});

describe("toLegacyChunk", () => {
  it("speaks the chat route's old protocol", () => {
    expect(toLegacyChunk({ type: "stage", stage: "search_plan", label: "x", status: "done", at: 1, counts: { facts: 1 } })).toBe(
      '§§P{"stage":"search_plan","label":"x","status":"done"}\n'
    );
    expect(toLegacyChunk({ type: "sources", sources: [], at: 1 })).toBe("§§S[]\n");
    expect(toLegacyChunk({ type: "memo", markdown: "# Memo", at: 1 })).toBe("# Memo");
    expect(toLegacyChunk({ type: "draft", markdown: "partial", parts: [], at: 1 })).toBe("");
    expect(toLegacyChunk({ type: "status", status: "failed", error: "boom", at: 1 })).toMatch(/Research pipeline error: boom/);
    expect(toLegacyChunk({ type: "status", status: "done", at: 1 })).toBe("");
  });
});
