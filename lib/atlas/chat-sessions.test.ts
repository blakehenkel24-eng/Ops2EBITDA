import { expect, test } from "vitest";
import {
  buildHistoryItems,
  cleanThreadTitle,
  deriveThreadTitle,
  patchOverride,
  syncRunParam,
  withRunParam,
  type ChatSession,
} from "./chat-sessions";
import type { ResearchRunSummary } from "./research-run";

const run = (over: Partial<ResearchRunSummary>): ResearchRunSummary => ({
  id: "wrun_1",
  mode: "market",
  subject: "Commercial pest control",
  status: "done",
  createdAt: 1_000,
  updatedAt: 2_000,
  ...over,
});

const session = (over: Partial<ChatSession>): ChatSession => ({
  id: "s1",
  title: "Route density",
  preview: "",
  updatedAt: 3_000,
  messages: [],
  ...over,
});

test("deriveThreadTitle trims filler, markers and length", () => {
  expect(deriveThreadTitle("[mode:market] commercial pest control")).toBe("Commercial pest control");
  expect(deriveThreadTitle("Can you explain route density in pest control?")).toBe("Explain route density in pest control");
  expect(deriveThreadTitle("/challenge the thesis")).toBe("Challenge: the thesis");
  expect(deriveThreadTitle("")).toBe("New chat");
  const long = deriveThreadTitle("How should a buy-and-build platform in HVAC services think about integration costs");
  expect(long.length).toBeLessThanOrEqual(49);
  expect(long.endsWith("…")).toBe(true);
});

test("cleanThreadTitle tidies model output and rejects junk", () => {
  expect(cleanThreadTitle('"Route density: pest control."')).toBe("Route density: pest control");
  expect(cleanThreadTitle("Title: Working capital — roll-ups\nextra")).toBe("Working capital: roll-ups");
  expect(cleanThreadTitle("   ")).toBe("");
  expect(cleanThreadTitle("x".repeat(80))).toBe("");
});

test("buildHistoryItems merges runs and chats, once each, with overrides", () => {
  const runs = [
    run({ id: "wrun_1", updatedAt: 2_000 }),
    run({ id: "wrun_2", subject: "commercial pest control ", status: "running", updatedAt: 5_000 }),
    run({ id: "wrun_3", mode: "company", subject: "Anticimex", updatedAt: 1_500 }),
  ];
  const sessions = [
    session({ id: "wrun_1", updatedAt: 4_000, report: { mode: "market" } }),
    session({ id: "s1" }),
    session({ id: "s-old-report", title: "Pharmerica", updatedAt: 100, report: { mode: "company" } }),
  ];
  const items = buildHistoryItems(sessions, runs, {
    wrun_3: { deleted: true },
    s1: { title: "Renamed", pinned: true },
  });

  // Repeat runs of one subject collapse to the most recently active one, carrying the count.
  expect(items.map((i) => i.id)).toEqual(["wrun_2", "s1", "s-old-report"]);
  expect(items[0]).toMatchObject({ kind: "report", status: "running", runCount: 2 });
  expect(items[1]).toMatchObject({ kind: "chat", title: "Renamed", pinned: true });
  expect(items[2]).toMatchObject({ kind: "report", mode: "company", status: "done" });
});

test("patchOverride drops empty entries", () => {
  const once = patchOverride({}, "a", { pinned: true });
  expect(once).toEqual({ a: { pinned: true } });
  expect(patchOverride(once, "a", { pinned: false })).toEqual({});
});

test("buildHistoryItems keeps a renamed or pinned repeat run listed on its own", () => {
  const runs = [run({ id: "a", updatedAt: 3_000 }), run({ id: "b", updatedAt: 2_000 })];
  const items = buildHistoryItems([], runs, { b: { pinned: true } });
  expect(items.map((i) => i.id).sort()).toEqual(["a", "b"]);
});

test("withRunParam sets and clears the run, keeping other params", () => {
  expect(withRunParam("https://x.test/bridge/chat?a=1#h", "wrun_9")).toBe("https://x.test/bridge/chat?a=1&run=wrun_9#h");
  expect(withRunParam("https://x.test/bridge/chat?run=wrun_9&a=1", null)).toBe("https://x.test/bridge/chat?a=1");
});

test("syncRunParam writes through the router-visible path (null state), never Next's internal state", () => {
  const calls: unknown[][] = [];
  const win = {
    location: { href: "https://x.test/bridge/chat" } as Location,
    history: { replaceState: (...args: unknown[]) => void calls.push(args) },
  };
  syncRunParam("wrun_1", win);
  expect(calls).toEqual([[null, "", "https://x.test/bridge/chat?run=wrun_1"]]);
  win.location.href = "https://x.test/bridge/chat?run=wrun_1";
  syncRunParam("wrun_1", win);
  expect(calls).toHaveLength(1);
});
