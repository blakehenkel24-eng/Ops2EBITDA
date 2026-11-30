import { describe, expect, it } from "vitest";
import { mergeRunLists, parseEventLines } from "./research-run-client";
import type { ResearchRunSummary, RunEvent } from "./research-run";

describe("parseEventLines", () => {
  it("parses whole lines, keeps the partial tail, and skips bad lines", () => {
    const events: RunEvent[] = [];
    const tail = parseEventLines(
      '{"type":"status","status":"running","at":1}\nnot json\n{"type":"memo","markdown":"# M","at":2}\n{"type":"st',
      (e) => events.push(e)
    );
    expect(events.map((e) => e.type)).toEqual(["status", "memo"]);
    expect(tail).toBe('{"type":"st');
  });
});

describe("mergeRunLists", () => {
  const summary = (id: string, createdAt: number, extra: Partial<ResearchRunSummary> = {}): ResearchRunSummary => ({
    id,
    mode: "market",
    subject: id,
    status: "running",
    createdAt,
    updatedAt: createdAt,
    ...extra,
  });

  it("prefers server status, keeps local-only runs, newest first", () => {
    const merged = mergeRunLists(
      [summary("a", 2, { status: "done" })],
      [summary("a", 2), summary("b", 3)]
    );
    expect(merged.map((r) => [r.id, r.status])).toEqual([
      ["b", "running"],
      ["a", "done"],
    ]);
  });

  it("keeps the local subject when the server only has a bare record", () => {
    const merged = mergeRunLists([summary("a", 1, { subject: "" })], [summary("a", 1, { subject: "HVAC" })]);
    expect(merged[0].subject).toBe("HVAC");
  });
});
