import { describe, expect, it } from "vitest";
import {
  citationCardData,
  citationMarkers,
  evidenceStrength,
  extractCover,
  formatAnswerMeta,
  formatReportDate,
  formatReportStats,
  formatSourceDate,
  groupSources,
  isFigure,
  looksLikeReport,
  parseReport,
  pendingItemCount,
  receiptHeading,
  selectFollowUps,
  slugify,
  sourceTypeLabel,
  stripSectionLead,
  type CitableSource,
} from "./answer-view";

const src = (rank: number, over: Partial<CitableSource> = {}): CitableSource => ({
  title: `Source ${rank}`,
  url: `https://www.site${rank}.com/page`,
  type: "tavily",
  signal: "tavily",
  snippet: "",
  query: "",
  rank,
  score: 50,
  ...over,
});
const sec = (rank: number) => src(rank, { type: "registry", signal: "sec-edgar", url: "https://www.sec.gov/x", title: "[SEC] Rollins — 10-K (2024-02-15)" });

const MEMO = `# Anticimex - Private Company Research Memo

## Executive Read

> **Executive Read:** A benchmark, not a target [1].

\`\`\`kpis
[{"label": "Acquisitions", "value": "400+", "cite": [2]}]
\`\`\`

- **Verdict.** Do not pursue [1][2].

## Business Overview

> **Business Overview:** Founded 1934 [3].

\`\`\`vega-lite
{"title": "## not a heading"}
\`\`\`

## Business Overview

Second section with the same name.

## Source Notes

Sources are mixed.`;

describe("parseReport", () => {
  it("splits on ## headings outside fences, with stable unique ids", () => {
    const report = parseReport(MEMO);
    expect(report.title).toBe("Anticimex - Private Company Research Memo");
    expect(report.sections.map((s) => [s.id, s.number])).toEqual([
      ["executive-read", 1],
      ["business-overview", 2],
      ["business-overview-2", 3],
      ["source-notes", 4],
    ]);
    expect(report.sections[1].body).toContain('"## not a heading"');
    expect(parseReport(MEMO).sections.map((s) => s.id)).toEqual(report.sections.map((s) => s.id));
  });

  it("treats short answers as chat, memos as reports", () => {
    expect(looksLikeReport(MEMO)).toBe(true);
    expect(looksLikeReport("# Acme - Private Company Research Memo\n\n## Executive Read\n> yes")).toBe(true);
    expect(looksLikeReport("## One\ntext\n## Two\ntext\n## Three\n## Four")).toBe(false);
    expect(looksLikeReport("# Plan\n## One\n## Two")).toBe(false);
  });

  it("slugifies headings without citations, markup or punctuation", () => {
    expect(slugify("Platform / Add-On Fit [3]")).toBe("platform-add-on-fit");
    expect(slugify("Industry Metrics, KPIs, and Valuation Context")).toBe("industry-metrics-kpis-and-valuation-context");
    expect(slugify("M&A and **Sponsor** Activity")).toBe("m-and-a-and-sponsor-activity");
    expect(slugify("!!!")).toBe("section");
  });
});

describe("extractCover", () => {
  it("lifts the verdict and KPI strip out of the Executive Read", () => {
    const exec = parseReport(MEMO).sections[0].body;
    const cover = extractCover(exec);
    expect(cover.verdict).toBe("A benchmark, not a target [1].");
    expect(cover.kpis).toContain('"Acquisitions"');
    expect(cover.rest).toBe("- **Verdict.** Do not pursue [1][2].");
  });

  it("leaves an unclosed KPI block in the body for the streaming placeholder", () => {
    const cover = extractCover('> **Executive Read:** Yes.\n\n```kpis\n[{"label": "A"');
    expect(cover.kpis).toBeNull();
    expect(cover.rest).toContain("```kpis");
  });

  it("strips the repeated section label from a section's opening blockquote", () => {
    expect(stripSectionLead("> **Business Overview:** Founded 1934 [3].", "Business Overview")).toBe("> Founded 1934 [3].");
    expect(stripSectionLead("> **Platform / Add-On Fit:** Yes.", "Platform / Add-On Fit")).toBe("> Yes.");
    expect(stripSectionLead("Plain text.", "Business Overview")).toBe("Plain text.");
  });
});

describe("citations and source cards", () => {
  it("collects every citation marker, repeats included", () => {
    expect(citationMarkers("A [1][2], B [3, 4; 5], again [1].")).toEqual([1, 2, 3, 4, 5, 1]);
  });

  it("labels source types", () => {
    expect(sourceTypeLabel(sec(1))).toBe("SEC filing");
    expect(sourceTypeLabel(src(1, { signal: "census-cbp", url: "https://api.census.gov/data" }))).toBe("Census");
    expect(sourceTypeLabel(src(1, { type: "registry", signal: "companies-house" }))).toBe("Registry");
    expect(sourceTypeLabel(src(1))).toBe("Web");
  });

  it("builds card data with a verified ledger quote", () => {
    const card = citationCardData({ ...sec(4), quote: "Revenue was $3.1 billion." });
    expect(card).toEqual({
      rank: 4,
      title: "Rollins — 10-K (2024-02-15)",
      url: "https://www.sec.gov/x",
      domain: "sec.gov",
      date: "15 Feb 2024",
      typeLabel: "SEC filing",
      quote: "Revenue was $3.1 billion.",
      quoteKind: "verified",
    });
  });

  it("falls back to a short search snippet as an unverified excerpt, never a full page", () => {
    const snippet = "Anticimex is a modern pest control company with operations in 22 countries worldwide.";
    expect(citationCardData(src(1, { snippet, domain: "anticimex.com", date: "2025-03" }))).toMatchObject({
      quote: snippet,
      quoteKind: "excerpt",
      domain: "anticimex.com",
      date: "Mar 2025",
    });
    expect(citationCardData(src(1, { snippet: "x ".repeat(400) })).quote).toBeUndefined();
  });

  it("heads the card as a receipt, saying whether the quote was verified", () => {
    expect(receiptHeading("verified")).toBe("Receipt · verified quote");
    expect(receiptHeading("excerpt")).toBe("Receipt · search excerpt, not verified");
    expect(receiptHeading(undefined)).toBe("Receipt");
  });

  it("formats source dates", () => {
    expect(formatSourceDate("2024-02-05")).toBe("5 Feb 2024");
    expect(formatSourceDate("2024-13")).toBeUndefined();
    expect(formatSourceDate(undefined)).toBeUndefined();
  });
});

describe("evidenceStrength", () => {
  const sources = [sec(1), ...Array.from({ length: 9 }, (_, i) => src(i + 2))];
  const cites = (...ranks: number[]) => ranks.map((r) => `[${r}]`).join(" ");

  it("is strong with eight distinct sources, or five including a filing", () => {
    expect(evidenceStrength("X", cites(2, 3, 4, 5, 6, 7, 8, 9), sources)).toMatchObject({ level: "strong", distinct: 8, primary: 0 });
    const s = evidenceStrength("Business Overview", "a [1] b [2] c [3, 4] d [4] [5]", sources)!;
    expect(s).toMatchObject({ level: "strong", distinct: 5, citations: 6, primary: 1 });
    expect(s.reason).toMatch(/5 distinct sources, 1 filing or government dataset/);
  });

  it("is moderate with four to seven web sources", () => {
    expect(evidenceStrength("X", cites(2, 3, 4, 5), sources)!.level).toBe("moderate");
    expect(evidenceStrength("X", cites(2, 3, 4, 5, 6, 7, 8, 2), sources)!.reason).toMatch(/7 distinct sources, all web\. Cross-check/);
  });

  it("is thin under four sources, and ignores ranks that are not sources", () => {
    expect(evidenceStrength("X", "only [2], [99]", sources)).toMatchObject({ level: "thin", distinct: 1 });
    expect(evidenceStrength("X", "[2] [3] [4]", sources)!.reason).toMatch(/only 3 sources/);
    expect(evidenceStrength("Sponsor Fit", "no cites", sources)!.reason).toMatch(/judgment/);
  });

  it("gives judgment and housekeeping sections no marker when they cite nothing", () => {
    expect(evidenceStrength("Source Notes", "[1][2][3][4]", sources)).toBeNull();
    expect(evidenceStrength("Diligence Agenda", "1. Ask for the QoE.", sources)).toBeNull();
    expect(evidenceStrength("Diligence Agenda", "Check [2]", sources)!.level).toBe("thin");
  });
});

describe("groupSources", () => {
  it("groups by type in a fixed order, cited first, with the sections that cite each", () => {
    const groups = groupSources(
      [src(3), sec(1), src(2), src(9, { type: "placeholder" })],
      [
        { title: "Executive Read", body: "x [2] [1]" },
        { title: "Risks", body: "y [2]" },
      ]
    );
    expect(groups.map((g) => g.label)).toEqual(["SEC filing", "Web"]);
    expect(groups[0].items[0].sections).toEqual(["Executive Read"]);
    expect(groups[1].items.map((i) => [i.source.rank, i.sections])).toEqual([
      [2, ["Executive Read", "Risks"]],
      [3, []],
    ]);
  });
});

describe("selectFollowUps", () => {
  it("returns three command chips chosen by what the answer discusses", () => {
    const chips = selectFollowUps("EV/EBITDA multiples for public peers trade at 12x. Valuation comps suggest a premium. Key risks: leverage and customer concentration.");
    expect(chips).toHaveLength(3);
    expect(chips[0]).toEqual({ label: "Find public comps", action: { type: "command", command: "comps" } });
    expect(chips.map((c) => c.action.type === "command" && c.action.command)).toContain("redflags");
  });

  it("falls back to a stable default order and ignores fenced blocks", () => {
    const chips = selectFollowUps("Hello there.\n```kpis\n[{\"label\": \"EBITDA multiples valuation comps\"}]\n```");
    expect(chips.map((c) => c.label)).toEqual(["Challenge this thesis", "Build management questions", "Find public comps"]);
  });
});

describe("meta lines", () => {
  it("formats the chat answer meta line", () => {
    expect(formatAnswerMeta({ durationMs: 18_200, usedLibrary: true, sourceCount: 3 })).toBe("Answered in 18s · operating library · 3 sources");
    expect(formatAnswerMeta({ durationMs: 95_000 }, 1)).toBe("Answered in 2 min · 1 source");
    expect(formatAnswerMeta(undefined, 0)).toBe("");
  });

  it("formats report stats and dates", () => {
    expect(formatReportStats({ sourceCount: 52, factCount: 223, durationMs: 240_000 })).toBe("223 receipts · 52 sources · 4 min");
    expect(formatReportStats({ sourceCount: 1234 })).toBe("1,234 receipts");
    expect(formatReportStats({ sourceCount: 3, factCount: 1 })).toBe("1 receipt · 3 sources");
    expect(formatReportDate(Date.UTC(2026, 10, 28, 23, 0))).toBe("28 Nov 2026");
  });
});

describe("typography and placeholders", () => {
  it("recognises figures, not phrases that merely contain a number", () => {
    for (const fig of ["$1.3B", "80-85%", "10-15x EBITDA", "~$217 million", "SEK 60 billion".replace("SEK ", ""), "400+", "−3.2%"]) {
      expect(isFigure(fig)).toBe(true);
    }
    for (const text of ["Cinven in 2023", "Not a live opportunity.", "2023 was a year of heavy consolidation activity", ""]) {
      expect(isFigure(text)).toBe(false);
    }
  });

  it("sizes pending blocks from the items streamed so far", () => {
    expect(pendingItemCount("kpis")).toBe(4);
    expect(pendingItemCount("kpis", '[{"label": "a"}, {"label": "b"}, {"label": "c"}, {"label": "d"}, {"label": "e"}')).toBe(5);
    expect(pendingItemCount("risks", '[{"risk": "a"}')).toBe(4);
    expect(pendingItemCount("bullbear", "")).toBe(3);
  });
});
