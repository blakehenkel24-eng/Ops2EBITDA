"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  STAGE_CATALOGUE,
  estimateRemaining,
  formatCounts,
  formatElapsed,
  formatEta,
  isTerminal,
  progressFraction,
  stageTimeline,
  type ResearchRun,
  type RunCounts,
  type StageView,
} from "@/lib/atlas/research-run";
import type { RunConnection } from "@/lib/atlas/research-run-client";
import { BridgeMark } from "@/components/icons";

/**
 * Chat answers before the first word: one quiet status line ("Checking the operating library…",
 * then "Writing…") behind a small cobalt bridge mark. It is replaced by the answer text, which
 * carries its own caret.
 */
export function AtlasResearchProgress({ visible, label = "Checking the operating library…" }: { visible: boolean; label?: string }) {
  if (!visible) return null;
  return (
    <div className="chat-status" role="status" aria-live="polite">
      <BridgeMark size={12} className="chat-status__glyph" aria-hidden="true" />
      <span className="chat-status__label">{label}</span>
    </div>
  );
}

function useNow(active: boolean) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [active]);
  return now;
}

const HEADLINE: Record<ResearchRun["status"], string> = {
  queued: "Starting the report",
  running: "Building the report",
  done: "Report ready",
  failed: "The report stopped",
  canceled: "Report canceled",
};

/**
 * A report run in progress: elapsed time, an ETA range, running counts, and the stage timeline.
 * Everything here is rebuilt from the run's event stream, so it reads the same after a reload.
 */
export function AtlasRunProgress({
  run,
  connection,
  onCancel,
  canceling,
  fullPageHref,
  notify,
  onRequestNotify,
}: {
  run: ResearchRun;
  connection: RunConnection;
  onCancel?: () => void;
  canceling?: boolean;
  /** Embedded chat: where to follow the run full page. */
  fullPageHref?: string;
  /** Browser notification state for "Notify me"; omit to hide the option. */
  notify?: "default" | "granted" | "denied" | "unsupported";
  onRequestNotify?: () => void;
}) {
  const running = !isTerminal(run.status);
  const now = useNow(running);
  const end = running ? now : Math.max(run.updatedAt, run.createdAt);
  const elapsed = formatElapsed(end - run.createdAt);
  const eta = running ? formatEta(estimateRemaining(run, now)) : "";
  const counts = formatCounts(run.counts);
  const voice = runVoice(run.counts);
  const timeline = stageTimeline(run);
  const fraction = progressFraction(run, now);
  const modeLabel = run.mode === "market" ? "Market research" : "Company research";

  return (
    <section className="atlas-run" aria-label={`${modeLabel}: ${run.subject}`}>
      <header className="atlas-run__head">
        <div className="min-w-0">
          <p className="atlas-run__title">
            {HEADLINE[run.status]}
            {run.subject && <span className="atlas-run__subject"> {run.subject}</span>}
          </p>
          <p className="atlas-run__meta" aria-live="off">
            <span className="atlas-run__num">{elapsed}</span> {running ? "elapsed" : "total"}
            {eta && <> · {eta}</>}
            {counts && !voice && <> · {counts}</>}
          </p>
          {voice && <p className="atlas-run__voice">{voice}</p>}
        </div>
        {running && onCancel && (
          <button type="button" className="atlas-run__cancel" onClick={onCancel} disabled={canceling}>
            {canceling ? "Canceling…" : "Cancel"}
          </button>
        )}
      </header>

      {running && (
        <p className="atlas-run__note atlas-run__leave">
          You can leave this page; the report keeps running.{" "}
          {fullPageHref ? (
            <Link href={fullPageHref}>Follow it full page</Link>
          ) : (
            "It stays in History."
          )}
          {notify === "default" && onRequestNotify && (
            <>
              {" "}
              <button type="button" className="atlas-run__link" onClick={onRequestNotify}>
                Notify me when it is ready
              </button>
            </>
          )}
          {notify === "granted" && <> You will get a notification when it is ready.</>}
        </p>
      )}

      {running && (
        <BridgeProgress stages={timeline} fraction={fraction} />
      )}

      <ol className="atlas-run__stages">
        {timeline.map((stage) => {
          const name = STAGE_CATALOGUE[stage.id]?.label ?? stage.label;
          const started = stage.status === "active" || stage.status === "done";
          // Results ("14 verified facts") and live counts ("1 of 3 groups done"), not the stage name again.
          const detail = started && stage.label !== name && (stage.status === "done" || /\d/.test(stage.label)) ? stage.label : "";
          const time =
            stage.status === "done" && "endedAt" in stage && stage.endedAt
              ? formatElapsed(stage.endedAt - stage.startedAt)
              : stage.status === "active" && running
                ? formatElapsed(now - stage.startedAt)
                : "";
          return (
            <li key={stage.id} className={`atlas-run__stage is-${stage.status}`}>
              <span className="atlas-run__marker" aria-hidden="true" />
              <span className="atlas-run__stage-name">
                {name}
                {detail && <span className="atlas-run__stage-detail">{detail}</span>}
              </span>
              <span className="atlas-run__num atlas-run__stage-time">{time}</span>
              <span className="sr-only">
                {stage.status === "done" ? "Complete" : stage.status === "active" ? "In progress" : stage.status === "skipped" ? "Skipped" : "Not started"}
              </span>
            </li>
          );
        })}
      </ol>

      <div aria-live="polite">
        {connection === "reconnecting" && running && <p className="atlas-run__note">Reconnecting to the run…</p>}
        {run.status === "failed" && run.error && <p className="atlas-run__error">{run.error}</p>}
      </div>
    </section>
  );
}

const n = (count: number, one: string, many = `${one}s`) => `${count.toLocaleString("en-US")} ${count === 1 ? one : many}`;

/**
 * The run's counts as one operator line ("Read 52 sources. Kept 223 verified facts."). Only
 * numbers the run has reported are used; with none yet, there is no line.
 */
function runVoice(counts: RunCounts): string {
  const lines: string[] = [];
  if (counts.sources !== undefined) {
    lines.push(`Read ${n(counts.sources, "source")}.`);
    if (counts.facts !== undefined) lines.push(`Kept ${n(counts.facts, "verified fact")}.`);
  } else if (counts.candidates !== undefined) {
    lines.push(`Found ${n(counts.candidates, "candidate source")}. Reading the best of them.`);
  }
  if (counts.gapsFilled) lines.push(`Filled ${n(counts.gapsFilled, "thin section")}.`);
  if (counts.exhibits) lines.push(`Pulled ${n(counts.exhibits, "data exhibit")}.`);
  return lines.join(" ");
}

/**
 * Run progress drawn as an EBITDA bridge: one bar per stage, stepping up toward the memo. Done
 * bars are cobalt, the current one breathes, pending ones sit in the line colour.
 */
function BridgeProgress({ stages, fraction }: { stages: StageView[]; fraction: number }) {
  const last = Math.max(1, stages.length - 1);
  return (
    <div
      className="atlas-run__bridge"
      role="progressbar"
      aria-label="Report progress"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(fraction * 100)}
    >
      {stages.map((stage, i) => (
        <span key={stage.id} className={`atlas-run__step is-${stage.status}`} style={{ height: `${32 + (68 * i) / last}%` }} />
      ))}
    </div>
  );
}
