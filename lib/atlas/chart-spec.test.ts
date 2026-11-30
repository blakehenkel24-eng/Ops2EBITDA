import { expect, test } from "vitest";
import { chartRowsToMarkdownTable, parseChartSpec, replaceChartBlocksWithTables } from "./chart-spec";

const spec = {
  $schema: "https://vega.github.io/schema/vega-lite/v6.json",
  title: "Market size ($bn) [1]",
  height: 900,
  config: { background: "red" },
  data: { values: [{ year: "2023", size: 21 }, { year: "2024", size: 23 }, { year: "2025", size: 24.5 }] },
  mark: { type: "bar", color: "hotpink" },
  encoding: { x: { field: "year", type: "ordinal" }, y: { field: "size", type: "quantitative" } },
};

test("parseChartSpec accepts inline data, strips styling, and applies layout defaults", () => {
  const result = parseChartSpec(JSON.stringify(spec));
  if (!result.ok) throw new Error(result.error);

  expect(result.title).toBe("Market size ($bn) [1]");
  expect(result.rows).toHaveLength(3);
  expect(result.spec.config).toBeUndefined();
  expect(result.spec.title).toBeUndefined();
  expect(result.spec.width).toBe("container");
  expect(result.spec.height).toBe(340);
});

test("parseChartSpec rejects external data, other grammars, bad JSON, and empty charts", () => {
  const withUrl = { ...spec, data: { url: "https://evil.example/data.csv" } };
  expect(parseChartSpec(JSON.stringify(withUrl))).toMatchObject({ ok: false });
  expect(parseChartSpec(JSON.stringify({ ...spec, $schema: "https://vega.github.io/schema/vega/v5.json" }))).toMatchObject({ ok: false });
  expect(parseChartSpec("{not json")).toMatchObject({ ok: false });
  expect(parseChartSpec(JSON.stringify({ ...spec, data: { values: [] } }))).toMatchObject({ ok: false, error: "This chart has no data to draw." });
  const linked = { ...spec, encoding: { ...spec.encoding, href: { field: "year" } } };
  expect(parseChartSpec(JSON.stringify(linked))).toMatchObject({ ok: false });
});

test("chart blocks become titled tables for exports", () => {
  const markdown = `Intro.\n\n\`\`\`vega-lite\n${JSON.stringify(spec)}\n\`\`\`\n\nAfter.`;
  const out = replaceChartBlocksWithTables(markdown);

  expect(out).not.toContain("vega-lite");
  expect(out).toContain("**Market size ($bn) [1]**");
  expect(out).toContain("| year | size |");
  expect(out).toContain("| 2025 | 24.5 |");
  expect(chartRowsToMarkdownTable([])).toBe("");
});
