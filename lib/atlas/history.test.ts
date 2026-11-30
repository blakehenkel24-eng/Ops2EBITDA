import { describe, expect, it } from "vitest";
import {
  continueCandidates,
  filterHistory,
  groupHistory,
  relativeTime,
  type HistoryItem,
} from "./history";

const NOW = new Date(2026, 10, 28, 15, 0, 0).getTime();
const at = (daysAgo: number, hour = 9) => new Date(2026, 10, 28 - daysAgo, hour, 0, 0).getTime();
const item = (id: string, over: Partial<HistoryItem> = {}): HistoryItem => ({
  id,
  kind: "chat",
  title: id,
  updatedAt: NOW,
  ...over,
});

describe("groupHistory", () => {
  it("buckets by local day, pinned first, empty groups dropped", () => {
    const groups = groupHistory(
      [
        item("old", { updatedAt: at(30) }),
        item("week", { updatedAt: at(5) }),
        item("yest", { updatedAt: at(1, 23) }),
        item("today-a", { updatedAt: at(0, 8) }),
        item("today-b", { updatedAt: at(0, 14) }),
        item("pin", { updatedAt: at(40), pinned: true }),
      ],
      NOW,
    );
    expect(groups.map((g) => g.id)).toEqual(["pinned", "today", "yesterday", "week", "older"]);
    expect(groups[1].items.map((i) => i.id)).toEqual(["today-b", "today-a"]);
    expect(groupHistory([item("a")], NOW).map((g) => g.label)).toEqual(["Today"]);
  });

  it("treats 7 days back as the previous week and 8 as older", () => {
    const g = groupHistory([item("a", { updatedAt: at(7) }), item("b", { updatedAt: at(8) })], NOW);
    expect(g.map((x) => x.id)).toEqual(["week", "older"]);
  });
});

describe("filterHistory", () => {
  const items = [
    item("Commercial pest control", { kind: "report", mode: "market" }),
    item("Pye-Barker Fire & Safety", { kind: "report", mode: "company" }),
    item("Route density question"),
  ];
  it("matches every word across title and mode tag", () => {
    expect(filterHistory(items, "pest market").map((i) => i.id)).toEqual(["Commercial pest control"]);
    expect(filterHistory(items, "COMPANY").map((i) => i.id)).toEqual(["Pye-Barker Fire & Safety"]);
    expect(filterHistory(items, "ask route")).toHaveLength(1);
  });
  it("returns everything for a blank query and nothing for a miss", () => {
    expect(filterHistory(items, "  ")).toHaveLength(3);
    expect(filterHistory(items, "zzz")).toHaveLength(0);
  });
});

describe("relativeTime", () => {
  it("steps from minutes to dates", () => {
    expect(relativeTime(NOW - 20_000, NOW)).toBe("just now");
    expect(relativeTime(NOW - 5 * 60_000, NOW)).toBe("5 min ago");
    expect(relativeTime(at(0, 9), NOW)).toBe("6 h ago");
    expect(relativeTime(at(1, 22), NOW)).toBe("Yesterday");
    expect(relativeTime(at(4), NOW)).toBe("4 d ago");
    expect(relativeTime(at(20), NOW)).toBe("Nov 8");
    expect(relativeTime(new Date(2025, 5, 3).getTime(), NOW)).toBe("Jun 3, 2025");
  });
});

describe("continueCandidates", () => {
  it("keeps reports only, running first, then newest", () => {
    const out = continueCandidates([
      item("chat", { updatedAt: NOW }),
      item("r1", { kind: "report", status: "done", updatedAt: at(1) }),
      item("r2", { kind: "report", status: "done", updatedAt: at(0) }),
      item("r3", { kind: "report", status: "running", updatedAt: at(3) }),
      item("r4", { kind: "report", status: "done", updatedAt: at(9) }),
    ]);
    expect(out.map((i) => i.id)).toEqual(["r3", "r2", "r1"]);
  });
});
