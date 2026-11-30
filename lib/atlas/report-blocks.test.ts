import { describe, expect, it } from "vitest";
import {
  bridgeRunningTotals,
  formatBridgeValue,
  parseBridge,
  parseBullBear,
  parseKpis,
  parseRisks,
  reportBlockKind,
  replaceReportBlocksWithTables,
  withCites,
} from "./report-blocks";

const KPIS = JSON.stringify([
  { label: "Market size", value: "$9.4bn", note: "2025E", cite: [3, 7] },
  { label: "CAGR", value: "6.1%" },
  { label: "EBITDA margin", value: 18, note: "Top quartile" },
]);

describe("report block parsing", () => {
  it("accepts valid KPIs, coercing numeric values and keeping citations", () => {
    const parsed = parseKpis(KPIS);
    expect(parsed.ok && parsed.kind === "kpis" && parsed.data).toEqual([
      { label: "Market size", value: "$9.4bn", note: "2025E", cite: [3, 7] },
      { label: "CAGR", value: "6.1%", note: undefined, cite: undefined },
      { label: "EBITDA margin", value: "18", note: "Top quartile", cite: undefined },
    ]);
  });

  it("accepts bull vs bear with a swing line, and tolerates a missing swing", () => {
    const parsed = parseBullBear(JSON.stringify({ rows: [{ bull: "Recurring revenue [2]", bear: "Churn [4]" }], swing: "Route density [5]" }));
    expect(parsed.ok && parsed.kind === "bullbear" && parsed.data.swing).toBe("Route density [5]");
    const noSwing = parseBullBear(JSON.stringify({ rows: [{ bull: "a", bear: "b" }] }));
    expect(noSwing.ok && noSwing.kind === "bullbear" && noSwing.data.swing).toBe("");
  });

  it("normalises severity aliases and rejects unknown ones", () => {
    const ok = parseRisks(JSON.stringify([{ risk: "Labour", severity: "Moderate", likelihood: "HIGH", mitigant: "Wage pass-through", cite: [2] }]));
    expect(ok.ok && ok.kind === "risks" && ok.data[0]).toMatchObject({ severity: "medium", likelihood: "high", cite: [2] });
    expect(parseRisks(JSON.stringify([{ risk: "x", severity: "extreme", mitigant: "y" }])).ok).toBe(false);
  });

  it("rejects invalid shapes without throwing", () => {
    expect(parseKpis("not json").ok).toBe(false);
    expect(parseKpis("[]").ok).toBe(false);
    expect(parseKpis(JSON.stringify([{ label: "A" }])).ok).toBe(false);
    expect(parseBullBear(JSON.stringify({ rows: [{ bull: "a" }] })).ok).toBe(false);
    expect(parseBullBear("[]").ok).toBe(false);
    expect(parseRisks(JSON.stringify([{ risk: "r", severity: "high" }])).ok).toBe(false);
  });

  it("treats streaming-incomplete JSON as invalid, never a throw", () => {
    const partial = KPIS.slice(0, KPIS.length - 25);
    expect(() => parseKpis(partial)).not.toThrow();
    expect(parseKpis(partial).ok).toBe(false);
    expect(parseRisks('[{"risk":"Labour","severity":"hi').ok).toBe(false);
  });

  it("maps fence languages and appends citation markers", () => {
    expect(reportBlockKind("KPIs")).toBe("kpis");
    expect(reportBlockKind("vega-lite")).toBeNull();
    expect(withCites("Margin 18%", [3, 7])).toBe("Margin 18% [3][7]");
    expect(withCites("Margin 18%")).toBe("Margin 18%");
  });
});

describe("report blocks flattened to markdown", () => {
  it("turns each block into a table, with the swing line and citations kept", () => {
    const md = replaceReportBlocksWithTables([
      "Intro",
      "```kpis",
      KPIS,
      "```",
      "```bullbear",
      JSON.stringify({ rows: [{ bull: "Sticky | customers [2]", bear: "Price war [4]" }], swing: "Density [5]" }),
      "```",
      "```risks",
      JSON.stringify([{ risk: "Labour", severity: "high", mitigant: "Pass-through", cite: [6] }]),
      "```",
    ].join("\n"));
    expect(md).toContain("| Market size | CAGR | EBITDA margin |");
    expect(md).toContain("| $9.4bn [3][7] | 6.1% | 18 |");
    expect(md).toContain("| Bull case | Bear case |");
    expect(md).toContain("Sticky / customers [2]");
    expect(md).toContain("> **Swing factor:** Density [5]");
    expect(md).toContain("| Risk | Severity | Mitigant |");
    expect(md).toContain("| Labour [6] | High | Pass-through |");
    expect(md).not.toContain("```");
  });

  it("falls back to a table of flat records, or the raw text, instead of dropping content", () => {
    const flat = replaceReportBlocksWithTables('```risks\n[{"name":"A","impact":"big"}]\n```');
    expect(flat).toContain("| name | impact |");
    expect(flat).toContain("| A | big |");
    expect(replaceReportBlocksWithTables("```kpis\nnot json at all\n```")).toBe("not json at all");
  });

  it("leaves unclosed fences and other fences alone", () => {
    const md = "```kpis\n[{\"label\":\"A\"";
    expect(replaceReportBlocksWithTables(md)).toBe(md);
    expect(replaceReportBlocksWithTables("```ts\nconst a = 1;\n```")).toBe("```ts\nconst a = 1;\n```");
  });
});

it("withCites does not repeat markers already in the text", () => {
  expect(withCites("Churn risk [18].", [18])).toBe("Churn risk [18].");
  expect(withCites("Churn risk [18].", [18, 19])).toBe("Churn risk [18]. [19]");
  expect(withCites("No cite", undefined)).toBe("No cite");
});

describe("EBITDA bridge block", () => {
  const BRIDGE = {
    unit: "$M",
    basis: "sourced",
    start: { label: "Entry EBITDA", value: 12 },
    steps: [
      { label: "Pricing discipline", value: 2.1, cite: [3] },
      { label: "Route density", value: "1.4" },
      { label: "Wage inflation", value: -0.8, cite: [5] },
    ],
    end: { label: "Exit EBITDA", value: 999 },
  };

  it("parses, recomputes the end value and keeps cites", () => {
    const parsed = parseBridge(JSON.stringify(BRIDGE));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok || parsed.kind !== "bridge") return;
    expect(parsed.data.end).toEqual({ label: "Exit EBITDA", value: 14.7 });
    expect(parsed.data.basis).toBe("sourced");
    expect(parsed.data.steps[0].cite).toEqual([3]);
    expect(parsed.data.steps[1].value).toBe(1.4);
    expect(bridgeRunningTotals(parsed.data)).toEqual([12, 14.1, 15.5, 14.7]);
    expect(reportBlockKind("Bridge")).toBe("bridge");
  });

  it("downgrades to illustrative when nothing is cited, and normalizes unit spellings", () => {
    const parsed = parseBridge(
      JSON.stringify({ ...BRIDGE, unit: "pp", steps: [{ label: "Mix", value: 1.5 }], end: undefined })
    );
    expect(parsed.ok && parsed.kind === "bridge" && parsed.data).toMatchObject({
      unit: "pts",
      basis: "illustrative",
      end: { label: "Exit EBITDA", value: 13.5 },
    });
  });

  it("rejects malformed bridges without throwing", () => {
    for (const bad of [
      "not json",
      "[]",
      JSON.stringify({ ...BRIDGE, unit: "$bn" }),
      JSON.stringify({ ...BRIDGE, start: { label: "Entry" } }),
      JSON.stringify({ ...BRIDGE, steps: [] }),
      JSON.stringify({ ...BRIDGE, steps: [{ label: "Pricing", value: "$2M" }] }),
      JSON.stringify({ ...BRIDGE, steps: [{ value: 2 }] }),
      JSON.stringify({ ...BRIDGE, steps: Array.from({ length: 9 }, (_, i) => ({ label: `L${i}`, value: 1 })) }),
    ]) {
      expect(parseBridge(bad).ok).toBe(false);
    }
  });

  it("formats values with unit and sign", () => {
    expect(formatBridgeValue(14.7, "$M")).toBe("$14.7M");
    expect(formatBridgeValue(2.1, "$M", true)).toBe("+$2.1M");
    expect(formatBridgeValue(-0.8, "%", true)).toBe("-0.8%");
    expect(formatBridgeValue(1.5, "pts", true)).toBe("+1.5 pts");
    expect(formatBridgeValue(1250, "$M")).toBe("$1,250M");
  });

  it("flattens to a lever / value / running total table with its basis, or a plain table when invalid", () => {
    const md = replaceReportBlocksWithTables("```bridge\n" + JSON.stringify(BRIDGE) + "\n```");
    expect(md).toContain("| Lever | Value ($M) | Running total |");
    expect(md).toContain("| Entry EBITDA | $12M | $12M |");
    expect(md).toContain("| Pricing discipline [3] | +$2.1M | $14.1M |");
    expect(md).toContain("| Wage inflation [5] | -$0.8M | $14.7M |");
    expect(md).toContain("| Exit EBITDA | $14.7M | $14.7M |");
    expect(md).toContain("Basis: Sourced");
    expect(md).not.toContain("```");

    const flat = replaceReportBlocksWithTables('```bridge\n{"unit": "$bn", "steps": [{"label": "Pricing", "value": 2}]}\n```');
    expect(flat).toContain("| label | value |");
    expect(replaceReportBlocksWithTables("```bridge\n{oops\n```")).toBe("{oops");
  });
});
