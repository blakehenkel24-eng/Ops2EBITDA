import type { ReactNode } from "react";
import { Ops2EBITDALogo } from "@/components/Ops2EBITDALogo";
import { formatReportDate, formatReportStats, type ReportMeta } from "@/lib/atlas/answer-view";
import { RECEIPT } from "@/lib/brand";

const MODE_LABEL = { market: "Market report", company: "Company report" } as const;

/**
 * The cover of a finished report, set as a memo: the Ops2EBITDA wordmark and memo number, mode and
 * date, the subject, the receipt count, the Executive Read verdict and the KPI strip. The run's
 * progress card collapses into the stats line.
 */
export function ReportCover({
  title,
  mode,
  meta,
  sourceCount,
  verdict,
  kpis,
  onOpenSources,
}: {
  title: string;
  mode?: "market" | "company";
  meta?: ReportMeta;
  sourceCount: number;
  verdict?: ReactNode;
  kpis?: ReactNode;
  onOpenSources?: () => void;
}) {
  const stats = formatReportStats({
    sourceCount: meta?.sourceCount ?? sourceCount,
    factCount: meta?.factCount,
    durationMs: meta?.durationMs,
  });
  const date = meta?.createdAt ? formatReportDate(meta.createdAt) : "";
  const kind = meta?.mode ?? mode;

  return (
    <header className="rpt-cover">
      <div className="rpt-cover__brand">
        <Ops2EBITDALogo className="rpt-cover__wordmark" />
      </div>
      <p className="rpt-cover__kicker">
        {kind && <span className="rpt-cover__mode">{MODE_LABEL[kind]}</span>}
        {date && <time dateTime={new Date(meta!.createdAt).toISOString()}>{date}</time>}
      </p>
      <h2 className="rpt-cover__title">{title}</h2>
      {(stats || onOpenSources) && (
        <p className="rpt-cover__stats">
          {stats && <span>{stats}</span>}
          {onOpenSources && (
            <button type="button" onClick={onOpenSources}>
              View {RECEIPT.plural}
            </button>
          )}
        </p>
      )}
      {verdict && (
        <p className="rpt-cover__verdict">
          <strong>Verdict.</strong> {verdict}
        </p>
      )}
      {kpis}
    </header>
  );
}
