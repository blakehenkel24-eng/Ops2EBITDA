/**
 * Validation and branding for model-written Vega-Lite charts.
 *
 * The model writes a ```vega-lite block holding one JSON spec. We only draw specs that carry
 * their own data (no URLs, so a chart can never fetch anything), strip any styling the model
 * tried to set, and apply the Atlas brand so every chart looks the same.
 */

export const MAX_CHART_ROWS = 500;
const MIN_HEIGHT = 220;
const MAX_HEIGHT = 340;
const DEFAULT_HEIGHT = 280;

/**
 * Brand Vol. 02 chart tokens, as hex so PNG export (canvas) renders them too. Derived from the
 * oklch tokens in app/globals.css. Cobalt leads (the operator "2"), navy is the second series,
 * ochre is kept for deltas and lines (the one warm note), then lighter cobalt and slate.
 */
export const ATLAS_CHART_COLORS = {
  ink: "#0b1422",
  stone: "#58616d",
  line: "#d2d8df",
  grid: "#e4e8ec",
  accent: "#115bcd",
  navy: "#1b345e",
  amber: "#b98935",
  accentLight: "#689bdb",
  slate: "#8b96a3",
  teal: "#3f7f80",
  plum: "#7a5a86",
  accentSoft: "#e6f1ff",
};

const CATEGORY_RANGE = [
  ATLAS_CHART_COLORS.accent,
  ATLAS_CHART_COLORS.navy,
  ATLAS_CHART_COLORS.amber,
  ATLAS_CHART_COLORS.accentLight,
  ATLAS_CHART_COLORS.slate,
  ATLAS_CHART_COLORS.teal,
  ATLAS_CHART_COLORS.plum,
  ATLAS_CHART_COLORS.stone,
];

const FONT = 'Cambria, Georgia, "Times New Roman", serif';

export const ATLAS_VEGA_CONFIG = {
  background: null,
  font: FONT,
  padding: { top: 4, right: 8, bottom: 4, left: 4 },
  view: { stroke: null },
  title: {
    font: FONT,
    fontSize: 14,
    fontWeight: 700,
    color: ATLAS_CHART_COLORS.ink,
    anchor: "start",
    offset: 12,
  },
  axis: {
    labelFont: FONT,
    titleFont: FONT,
    labelColor: ATLAS_CHART_COLORS.stone,
    titleColor: ATLAS_CHART_COLORS.stone,
    labelFontSize: 11,
    titleFontSize: 11,
    titleFontWeight: 400,
    domainColor: ATLAS_CHART_COLORS.line,
    tickColor: ATLAS_CHART_COLORS.line,
    gridColor: ATLAS_CHART_COLORS.grid,
    labelPadding: 4,
  },
  axisX: { grid: false },
  legend: {
    labelFont: FONT,
    titleFont: FONT,
    labelColor: ATLAS_CHART_COLORS.ink,
    titleColor: ATLAS_CHART_COLORS.stone,
    labelFontSize: 11,
    titleFontSize: 11,
    titleFontWeight: 400,
    orient: "bottom",
    symbolType: "square",
  },
  range: { category: CATEGORY_RANGE, ramp: [ATLAS_CHART_COLORS.accentSoft, ATLAS_CHART_COLORS.accent] },
  mark: { color: ATLAS_CHART_COLORS.accent },
  bar: { color: ATLAS_CHART_COLORS.accent, cornerRadiusEnd: 2 },
  // Lines default to ochre so a line layered on cobalt bars (revenue + margin) stays readable.
  line: { color: ATLAS_CHART_COLORS.amber, strokeWidth: 2.5 },
  area: { color: ATLAS_CHART_COLORS.accent, opacity: 0.85 },
  point: { color: ATLAS_CHART_COLORS.amber, filled: true, size: 40 },
  rule: { color: ATLAS_CHART_COLORS.stone },
  text: { font: FONT, color: ATLAS_CHART_COLORS.ink },
  arc: { stroke: "#ffffff", strokeWidth: 1 },
};

export type ChartSpecResult =
  | { ok: true; spec: Record<string, unknown>; title: string; rows: Record<string, unknown>[] }
  | { ok: false; error: string };

type Json = Record<string, unknown>;

function isObject(value: unknown): value is Json {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** True if any object in the tree uses a key that could load or link to outside content. */
function hasExternalReference(value: unknown): boolean {
  if (Array.isArray(value)) return value.some(hasExternalReference);
  if (!isObject(value)) return false;
  return Object.entries(value).some(
    ([key, child]) => key === "url" || key === "href" || hasExternalReference(child)
  );
}

/** Remove model-set styling so the Atlas theme always wins. */
function stripStyling(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stripStyling);
  if (!isObject(value)) return value;
  const out: Json = {};
  for (const [key, child] of Object.entries(value)) {
    if (key === "config" || key === "background" || key === "usermeta") continue;
    out[key] = stripStyling(child);
  }
  return out;
}

/** Collect every inline row so the chart can also be exported or shown as a table. */
function collectRows(spec: Json): Json[] {
  const rows: Json[] = [];
  const visit = (node: unknown) => {
    if (Array.isArray(node)) return node.forEach(visit);
    if (!isObject(node)) return;
    if (isObject(node.data) && Array.isArray(node.data.values)) {
      rows.push(...node.data.values.filter(isObject));
    }
    for (const [key, child] of Object.entries(node)) {
      if (key !== "data") visit(child);
    }
  };
  visit(spec);
  return rows;
}

function readTitle(spec: Json): string {
  if (typeof spec.title === "string") return spec.title;
  if (isObject(spec.title) && typeof spec.title.text === "string") return spec.title.text;
  return "Chart";
}

export function parseChartSpec(source: string): ChartSpecResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(source);
  } catch {
    return { ok: false, error: "The chart spec is not valid JSON." };
  }
  if (!isObject(parsed)) return { ok: false, error: "The chart spec must be a JSON object." };

  const schema = typeof parsed.$schema === "string" ? parsed.$schema : "";
  if (schema && !/vega-lite/i.test(schema)) {
    return { ok: false, error: "Only Vega-Lite charts are supported." };
  }
  if (hasExternalReference(parsed)) {
    return { ok: false, error: "Charts can only use data written into the chart." };
  }

  const spec = stripStyling(parsed) as Json;
  const rows = collectRows(spec);
  if (rows.length === 0) return { ok: false, error: "This chart has no data to draw." };
  if (rows.length > MAX_CHART_ROWS) {
    return { ok: false, error: `This chart has more than ${MAX_CHART_ROWS} data points.` };
  }

  const title = readTitle(spec);
  // The card shows the title above the chart, so Vega does not draw it a second time.
  delete spec.title;
  spec.width = "container";
  const height = typeof spec.height === "number" ? spec.height : DEFAULT_HEIGHT;
  spec.height = Math.min(MAX_HEIGHT, Math.max(MIN_HEIGHT, height));
  if (spec.autosize === undefined) spec.autosize = { type: "fit-x", contains: "padding" };

  return { ok: true, spec, title, rows };
}

/** Markdown table fallback for exports and for readers who want the numbers. */
export function chartRowsToMarkdownTable(rows: Record<string, unknown>[], maxRows = 40): string {
  if (rows.length === 0) return "";
  const headers = Array.from(new Set(rows.flatMap((row) => Object.keys(row))));
  const cell = (value: unknown) =>
    value === undefined || value === null ? "" : String(value).replace(/\|/g, "/");
  const lines = [
    `| ${headers.join(" | ")} |`,
    `| ${headers.map(() => "---").join(" | ")} |`,
    ...rows.slice(0, maxRows).map((row) => `| ${headers.map((h) => cell(row[h])).join(" | ")} |`),
  ];
  if (rows.length > maxRows) lines.push(`| ${headers.map((_, i) => (i === 0 ? `+${rows.length - maxRows} more rows` : "")).join(" | ")} |`);
  return lines.join("\n");
}

const CHART_FENCE = /```vega-lite[^\n]*\n([\s\S]*?)```/g;

/**
 * Replace chart blocks with a titled data table, for outputs that cannot draw Vega
 * (PDF/Word export, plain-text copy).
 */
export function replaceChartBlocksWithTables(markdown: string): string {
  return markdown.replace(CHART_FENCE, (_block, source: string) => {
    const parsed = parseChartSpec(source.trim());
    if (!parsed.ok) return "";
    return `**${parsed.title}**\n\n${chartRowsToMarkdownTable(parsed.rows)}`;
  });
}
