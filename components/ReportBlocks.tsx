import { useId, type CSSProperties, type ReactNode } from "react";
import {
  BRIDGE_BASIS_LABEL,
  SEVERITY_LABEL,
  bridgeRunningTotals,
  fallbackRows,
  formatBridgeValue,
  parseReportBlock,
  withCites,
  type BridgeData,
  type ReportBlockKind,
  type Severity,
} from "@/lib/atlas/report-blocks";
import { pendingItemCount } from "@/lib/atlas/answer-view";

/** Renders inline markdown (bold, [n] citation links) with the message's source context. */
type RenderInline = (text: string) => ReactNode;

const PENDING_LABEL: Record<ReportBlockKind, string> = {
  kpis: "Building key figures…",
  bullbear: "Building bull and bear cases…",
  risks: "Building risk grid…",
  bridge: "Sizing the EBITDA bridge…",
};

/** Start, end and one row per lever streamed so far; at least a typical five-row bridge. */
function pendingBridgeRows(source = ""): number {
  return Math.min(10, Math.max(5, (source.match(/"label"\s*:/g)?.length ?? 0) + 1));
}

/**
 * Placeholder while a block's fence is still streaming in, drawn at roughly the final block's
 * size so the page does not jump when the JSON closes.
 */
export function ReportBlockPending({ kind, source }: { kind: ReportBlockKind; source?: string }) {
  const count = kind === "bridge" ? pendingBridgeRows(source) : pendingItemCount(kind, source);
  return (
    <div className={`rb-pending rb-pending--${kind}`} role="status" aria-label={PENDING_LABEL[kind]}>
      {kind === "kpis" ? (
        <div className="rb-pending__kpis">
          {Array.from({ length: count }, (_, i) => (
            <span key={i} className="rb-pending__tile" />
          ))}
        </div>
      ) : (
        <div className="rb-pending__rows">
          <span className="rb-pending__head">{PENDING_LABEL[kind]}</span>
          {Array.from({ length: count }, (_, i) => (
            <span key={i} className="rb-pending__row" />
          ))}
        </div>
      )}
    </div>
  );
}

/** A typed report block. Invalid JSON falls back to a table or plain text and never throws. */
export function ReportBlock({
  kind,
  source,
  renderInline,
}: {
  kind: ReportBlockKind;
  source: string;
  renderInline: RenderInline;
}) {
  const parsed = parseReportBlock(kind, source);
  if (!parsed.ok) return <ReportBlockFallback source={source} renderInline={renderInline} />;

  if (parsed.kind === "kpis") {
    return (
      <dl className="rb-kpis" data-count={parsed.data.length}>
        {parsed.data.map((kpi, i) => (
          <div className="rb-kpi" key={i}>
            <dt>{renderInline(kpi.label)}</dt>
            <dd className="rb-kpi__value">
              {renderInline(kpi.value)}
              {kpi.cite && <span className="rb-kpi__cite">{renderInline(withCites("", kpi.cite).trim())}</span>}
            </dd>
            {kpi.note && <dd className="rb-kpi__note">{renderInline(kpi.note)}</dd>}
          </div>
        ))}
      </dl>
    );
  }

  if (parsed.kind === "bridge") return <BridgeWaterfall data={parsed.data} renderInline={renderInline} />;

  if (parsed.kind === "bullbear") {
    const { rows, swing } = parsed.data;
    return (
      <div className="rb-bullbear">
        <table className="rb-grid">
          <thead>
            <tr>
              <th scope="col">Bull case</th>
              <th scope="col">Bear case</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row, i) => (
              <tr key={i}>
                <td data-label="Bull case">{renderInline(row.bull)}</td>
                <td data-label="Bear case">{renderInline(row.bear)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {swing && (
          <p className="rb-swing">
            <strong>Swing factor</strong> {renderInline(swing)}
          </p>
        )}
      </div>
    );
  }

  const hasLikelihood = parsed.data.some((r) => r.likelihood);
  return (
    <div className="rb-risks">
      <table className="rb-grid">
        <thead>
          <tr>
            <th scope="col">Risk</th>
            <th scope="col">Severity</th>
            {hasLikelihood && <th scope="col">Likelihood</th>}
            <th scope="col">Mitigant</th>
          </tr>
        </thead>
        <tbody>
          {parsed.data.map((risk, i) => (
            <tr key={i}>
              <td data-label="Risk">{renderInline(withCites(risk.risk, risk.cite))}</td>
              <td data-label="Severity">
                <SeverityTag level={risk.severity} />
              </td>
              {hasLikelihood && (
                <td data-label="Likelihood">{risk.likelihood ? <SeverityTag level={risk.likelihood} /> : null}</td>
              )}
              <td data-label="Mitigant">{renderInline(risk.mitigant)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/**
 * The EBITDA bridge as a flat horizontal waterfall: one row per bar so long lever names and narrow
 * screens both fit. Start and end bars rise from zero; each lever floats from the running total
 * before it to the one after, joined by a hairline connector. Every row is readable text (label,
 * signed value, running total), so the bars themselves are decoration for assistive tech.
 */
function BridgeWaterfall({ data, renderInline }: { data: BridgeData; renderInline: RenderInline }) {
  const { unit, basis, start, steps, end } = data;
  const totals = bridgeRunningTotals(data);
  const lo = Math.min(0, ...totals);
  const hi = Math.max(0, ...totals);
  const span = hi - lo || 1;
  const at = (v: number) => ((v - lo) / span) * 100;
  const bar = (from: number, to: number): CSSProperties => ({
    left: `${at(Math.min(from, to))}%`,
    width: `max(2px, ${at(Math.max(from, to)) - at(Math.min(from, to))}%)`,
  });
  const fmt = (v: number, signed = false) => formatBridgeValue(v, unit, signed);
  const basisLabel = BRIDGE_BASIS_LABEL[basis];
  const summary = `${basisLabel} EBITDA bridge in ${unit}: ${start.label} ${fmt(start.value)}, ${steps.length} ${
    steps.length === 1 ? "lever" : "levers"
  } net ${fmt(end.value - start.value, true)}, ${end.label} ${fmt(end.value)}.`;
  const descId = useId();

  // linkIn/linkOut: where the connector meets this row from above and leaves it below (the running
  // total before and after the bar), so the rule stays continuous when a label wraps.
  type Row = {
    key: string;
    label: ReactNode;
    value: string;
    total?: string;
    style: CSSProperties;
    tone: "total" | "up" | "down";
    linkIn?: number;
    linkOut?: number;
  };
  const rows: Row[] = [
    {
      key: "start",
      label: renderInline(withCites(start.label, start.cite)),
      value: fmt(start.value),
      style: bar(0, start.value),
      tone: "total",
      linkOut: at(start.value),
    },
    ...steps.map((step, i): Row => ({
      key: `step-${i}`,
      label: renderInline(withCites(step.label, step.cite)),
      value: fmt(step.value, true),
      total: fmt(totals[i + 1]),
      style: bar(totals[i], totals[i + 1]),
      tone: step.value < 0 ? "down" : "up",
      linkIn: at(totals[i]),
      linkOut: at(totals[i + 1]),
    })),
    { key: "end", label: end.label, value: fmt(end.value), style: bar(0, end.value), tone: "total", linkIn: at(end.value) },
  ];

  return (
    <figure className="rb-bridge" aria-describedby={descId}>
      <figcaption className="rb-bridge__head">
        <span className="rb-bridge__title">
          {start.label} to {end.label} <span className="rb-bridge__unit">{unit}</span>
        </span>
        <span className={`rb-bridge__tag rb-bridge__tag--${basis}`}>{basisLabel}</span>
      </figcaption>
      <p id={descId} className="sr-only">{summary}</p>
      <ol className="rb-bridge__rows">
        {rows.map((row) => (
          <li key={row.key} className={`rb-bridge__row rb-bridge__row--${row.tone}`}>
            <span className="rb-bridge__label">{row.label}</span>
            <span className="rb-bridge__track" aria-hidden="true">
              {row.linkIn !== undefined && <span className="rb-bridge__link rb-bridge__link--in" style={{ left: `${row.linkIn}%` }} />}
              <span className="rb-bridge__bar" style={row.style} />
              {row.linkOut !== undefined && <span className="rb-bridge__link rb-bridge__link--out" style={{ left: `${row.linkOut}%` }} />}
            </span>
            <span className="rb-bridge__value">
              {row.value}
              {row.total && <span className="rb-bridge__total"><span className="sr-only">, running total </span>{row.total}</span>}
            </span>
          </li>
        ))}
      </ol>
    </figure>
  );
}

/** Text label first; the swatch only reinforces it. */
function SeverityTag({ level }: { level: Severity }) {
  return <span className={`rb-sev rb-sev--${level}`}>{SEVERITY_LABEL[level]}</span>;
}

function ReportBlockFallback({ source, renderInline }: { source: string; renderInline: RenderInline }) {
  const rows = fallbackRows(source);
  if (!rows) {
    return (
      <pre className="my-4 overflow-x-auto rounded-lg bg-[oklch(95%_0.006_240)] px-4 py-3 text-[13px] text-ink/80">
        <code>{source}</code>
      </pre>
    );
  }
  const headers = Array.from(new Set(rows.flatMap((r) => Object.keys(r))));
  return (
    <div className="rb-fallback">
      <table className="rb-grid">
        <thead>
          <tr>
            {headers.map((h) => (
              <th key={h} scope="col">{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr key={i}>
              {headers.map((h) => (
                <td key={h} data-label={h}>{renderInline(row[h] ?? "")}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
