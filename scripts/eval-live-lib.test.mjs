import { describe, it, expect } from "vitest";
import {
  extractSectionList, parseStream, createStreamParser, computeMetrics,
  combineVerdicts, mapWinner, countTables, countCharts, countSourcedNumbers, parseJudgeJson,
} from "./eval-live-lib.mjs";
import { readFileSync } from "node:fs";

const sources = [
  { title: "A", url: "https://www.a.com/x", type: "web", signal: "s", rank: 1, score: 9 },
  { title: "B", url: "https://b.org/y", type: "web", signal: "s", rank: 2, score: 8 },
  { title: "C", url: "https://a.com/z", type: "web", signal: "s", rank: 3, score: 7 },
];
const memo = [
  "## Executive Read",
  "The market is $12.5B growing 6% a year [1]. Margins hit 18% [2][3].",
  "An unsourced claim of 40% here.",
  "## Market Definition",
  "Bad cite [9]. Also [1, 2].",
  "| a | b |", "|---|---|", "| 1 | 2 |",
  "```vega-lite", '{"mark":"bar"}', "```",
  "## 3. Source Notes",
].join("\n");
const stream = `§§P{"stage":"search"}\n§§S${JSON.stringify(sources)}\n${memo}`;

describe("section list", () => {
  it("reads real prompts.ts", () => {
    const src = readFileSync(new URL("../lib/atlas/prompts.ts", import.meta.url), "utf8");
    expect(extractSectionList(src, "MARKET_REQUIRED_SECTIONS")).toContain("Source Notes");
    expect(extractSectionList(src, "COMPANY_REQUIRED_SECTIONS")).toContain("Sponsor Fit");
  });
});

describe("stream + metrics", () => {
  it("parses events and memo", () => {
    let t = 0;
    const p = parseStream(stream, () => ++t);
    expect(p.progress).toEqual([{ stage: "search" }]);
    expect(p.sources).toHaveLength(3);
    expect(p.memo.startsWith("## Executive Read")).toBe(true);
    expect(p.firstProgressAt).toBeLessThan(p.firstMemoAt);
  });
  it("handles chunk splits mid-prefix", () => {
    const p = createStreamParser(() => 5);
    for (const c of stream.match(/[\s\S]{1,7}/g)) p.feed(c);
    const r = p.end();
    expect(r.sources).toHaveLength(3);
    expect(r.progress).toHaveLength(1);
    expect(r.memo).toBe(memo);
  });
  it("computes metrics", () => {
    const parsed = parseStream(stream, () => 1500);
    const m = computeMetrics({ parsed, startedAt: 1000, endedAt: 4000, required: ["Executive Read", "Market Definition", "Source Notes", "Value Chain"] });
    expect(m.totalMs).toBe(3000);
    expect(m.firstMemoMs).toBe(500);
    expect(m.sourceCount).toBe(3);
    expect(m.distinctCited).toBe(3);
    expect(m.invalidCitations).toBe(1);
    expect(m.citedShare).toBe(1);
    expect(m.distinctDomains).toBe(2);
    expect(m.sectionsPresent).toBe(3);
    expect(m.sectionsMissing).toEqual(["Value Chain"]);
    expect(m.tables).toBe(1);
    expect(m.charts).toBe(1);
    expect(m.errors).toEqual([]);
  });
  it("counts sourced numbers only in cited sentences", () => {
    expect(countSourcedNumbers("Revenue is $12.5B and 6% growth [1]. Unsourced 40% here.")).toBe(2);
  });
  it("flags pipeline errors", () => {
    const parsed = parseStream("Research pipeline error: boom", () => 1);
    expect(computeMetrics({ parsed, startedAt: 0, endedAt: 1, required: [] }).errors).toContain("Research pipeline error");
  });
  it("tables and charts", () => {
    expect(countTables("| a | b |\n|---|---|\n| 1 | 2 |")).toBe(1);
    expect(countCharts("```vega-lite\n{}\n```\n```js\n```")).toBe(1);
  });
});

describe("judge", () => {
  it("maps and combines", () => {
    expect(mapWinner("A", true)).toBe("cur");
    expect(mapWinner("A", false)).toBe("base");
    expect(combineVerdicts("cur", "cur")).toBe("win");
    expect(combineVerdicts("cur", "tie")).toBe("win");
    expect(combineVerdicts("base", "base")).toBe("loss");
    expect(combineVerdicts("cur", "base")).toBe("tie");
    expect(parseJudgeJson('x {"winner":"B","reasons":"r"} y').winner).toBe("B");
  });
});
