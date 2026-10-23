"use client";

import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import {
  ATLAS_VEGA_CONFIG,
  chartRowsToMarkdownTable,
  parseChartSpec,
} from "@/lib/atlas/chart-spec";
import "@/app/atlas-chart.css";

type Status = "loading" | "ready" | "error";

/** Placeholder while the model is still writing a chart block. */
export function AtlasChartPending() {
  return (
    <figure className="atlas-chart-card atlas-chart-card--pending" aria-live="polite">
      <div className="atlas-chart-skeleton">Drawing chart…</div>
    </figure>
  );
}

/** Renders one model-written Vega-Lite spec as a branded chart card. */
export function AtlasChart({
  source,
  renderTitle = (title) => title,
}: {
  source: string;
  /** Lets the message renderer turn [n] markers in the title into source links. */
  renderTitle?: (title: string) => ReactNode;
}) {
  const parsed = useMemo(() => parseChartSpec(source), [source]);
  const containerRef = useRef<HTMLDivElement>(null);
  const [status, setStatus] = useState<Status>(parsed.ok ? "loading" : "error");
  const [error, setError] = useState(parsed.ok ? "" : parsed.error);
  const [showData, setShowData] = useState(false);

  useEffect(() => {
    if (!parsed.ok || !containerRef.current) return;
    const container = containerRef.current;
    let cancelled = false;
    let finalize: (() => void) | undefined;
    let observer: ResizeObserver | undefined;

    (async () => {
      try {
        const { default: embed, vega } = await import("vega-embed");
        if (cancelled) return;

        // Belt and braces: validation already rejects URLs, and this loader refuses any fetch.
        const loader = vega.loader();
        const refuse = () => Promise.reject(new Error("Charts can only use data written into the chart."));
        loader.load = refuse;
        loader.sanitize = refuse;

        const result = await embed(container, parsed.spec as never, {
          mode: "vega-lite",
          renderer: "svg",
          config: ATLAS_VEGA_CONFIG as never,
          loader,
          actions: { export: { svg: true, png: true }, source: false, compiled: false, editor: false },
          downloadFileName: parsed.title.replace(/[^\w-]+/g, "-").slice(0, 60) || "atlas-chart",
        });
        if (cancelled) {
          result.finalize();
          return;
        }
        finalize = result.finalize;

        let width = container.clientWidth;
        observer = new ResizeObserver(() => {
          if (container.clientWidth === width) return;
          width = container.clientWidth;
          result.view.resize().runAsync();
        });
        observer.observe(container);
        setStatus("ready");
      } catch (err) {
        if (cancelled) return;
        setStatus("error");
        setError(err instanceof Error && err.message ? err.message : "This chart could not be drawn.");
      }
    })();

    return () => {
      cancelled = true;
      observer?.disconnect();
      finalize?.();
    };
  }, [parsed]);

  const rows = parsed.ok ? parsed.rows : [];
  const title = parsed.ok ? parsed.title : "Chart";

  return (
    <figure className="atlas-chart-card">
      <figcaption className="atlas-chart-head">
        <span className="atlas-chart-title">{renderTitle(title)}</span>
      </figcaption>

      {status === "loading" && <div className="atlas-chart-skeleton">Loading chart…</div>}
      {status === "error" && <p className="atlas-chart-error">Couldn’t draw this chart: {error}</p>}
      <div
        ref={containerRef}
        className="atlas-chart-body"
        hidden={status === "error"}
        aria-label={title.replace(/\s*(\[\d+\])+\s*$/, "")}
        role="img"
      />

      {rows.length > 0 && (
        <div className="atlas-chart-foot">
          <button type="button" onClick={() => setShowData((open) => !open)} aria-expanded={showData}>
            {showData ? "Hide data" : "Show data"}
          </button>
        </div>
      )}
      {showData && <ChartDataTable rows={rows} />}
    </figure>
  );
}

function ChartDataTable({ rows }: { rows: Record<string, unknown>[] }) {
  const markdownLines = chartRowsToMarkdownTable(rows, rows.length).split("\n");
  const cells = (line: string) => line.split("|").slice(1, -1).map((cell) => cell.trim());
  const headers = cells(markdownLines[0]);
  const body = markdownLines.slice(2).map(cells);

  return (
    <div className="atlas-chart-data overflow-x-auto">
      <table>
        <thead>
          <tr>
            {headers.map((header) => (
              <th key={header} scope="col">{header}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {body.map((row, i) => (
            <tr key={i}>
              {row.map((cell, j) => (
                <td key={j}>{cell}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
