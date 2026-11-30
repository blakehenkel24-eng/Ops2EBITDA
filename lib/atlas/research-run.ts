/**
 * Research runs: the shape of a durable report run and the events its workflow emits.
 *
 * Client-safe (no server imports). The workflow steps append RunEvents to the run's durable
 * stream and fold them into the stored snapshot with `applyRunEvent`; the browser replays the
 * same events through the same reducer, so a reload or a new tab rebuilds the exact view.
 */
import type { ResearchSource } from "./types";

export type ReportMode = "market" | "company";
export type RunStatus = "queued" | "running" | "done" | "failed" | "canceled";
export type StageStatus = "active" | "done";

/**
 * A source as the reader sees it. `quote` is the best grounded fact-ledger quote for the source,
 * `date` is "YYYY-MM-DD" or "YYYY-MM" when known; both are optional so older runs still render.
 */
export type CitedSource = Pick<ResearchSource, "title" | "url" | "type" | "signal" | "rank" | "score"> & {
  quote?: string;
  date?: string;
  domain?: string;
};

export interface RunStage {
  id: string;
  label: string;
  status: StageStatus;
  startedAt: number;
  endedAt?: number;
}

export interface RunCounts {
  candidates?: number;
  sources?: number;
  facts?: number;
  thinSections?: number;
  gapsFilled?: number;
  insights?: number;
  exhibits?: number;
  groupsDone?: number;
  groupsTotal?: number;
}

export type RunEvent =
  | { type: "status"; status: RunStatus; at: number; plan?: string[]; error?: string }
  | { type: "stage"; stage: string; label: string; status: StageStatus; at: number; counts?: RunCounts }
  | { type: "sources"; sources: CitedSource[]; at: number }
  /** The memo so far, assembled in canonical order from the parts written (judgment first). */
  | { type: "draft"; markdown: string; parts: string[]; at: number }
  | { type: "memo"; markdown: string; at: number };

export interface ResearchRun {
  id: string;
  mode: ReportMode;
  subject: string;
  dealId: string | null;
  status: RunStatus;
  /** Stage ids this run expects, in order; drives the timeline and the ETA. */
  plan: string[];
  stages: RunStage[];
  counts: RunCounts;
  sources: CitedSource[];
  draft: string | null;
  draftParts: string[];
  memo: string | null;
  error: string | null;
  createdAt: number;
  updatedAt: number;
}

export type ResearchRunSummary = Pick<
  ResearchRun,
  "id" | "mode" | "subject" | "status" | "createdAt" | "updatedAt"
>;

export function createRun(init: {
  id: string;
  mode: ReportMode;
  subject: string;
  dealId?: string | null;
  createdAt?: number;
}): ResearchRun {
  const createdAt = init.createdAt ?? Date.now();
  return {
    id: init.id,
    mode: init.mode,
    subject: init.subject,
    dealId: init.dealId ?? null,
    status: "queued",
    plan: defaultPlan(true),
    stages: [],
    counts: {},
    sources: [],
    draft: null,
    draftParts: [],
    memo: null,
    error: null,
    createdAt,
    updatedAt: createdAt,
  };
}

/** Workflow run ids ("wrun_…"): letters, digits, "_" and "-". */
export function isRunId(value: unknown): value is string {
  return typeof value === "string" && /^[A-Za-z0-9_-]{6,100}$/.test(value);
}

export function isTerminal(status: RunStatus): boolean {
  return status === "done" || status === "failed" || status === "canceled";
}

/**
 * Fold one event into the snapshot. Pure and idempotent: replaying the same event (a retried step
 * re-emits its events) leaves the snapshot as it was, apart from `updatedAt`.
 */
export function applyRunEvent(run: ResearchRun, event: RunEvent): ResearchRun {
  const updatedAt = Math.max(run.updatedAt, event.at);
  switch (event.type) {
    case "status": {
      // A finished run stays finished: a late "running" from a retried step must not reopen it.
      if (isTerminal(run.status) && !isTerminal(event.status)) return run;
      return {
        ...run,
        status: event.status,
        plan: event.plan ?? run.plan,
        error: event.error ?? (event.status === "failed" ? run.error ?? "The report failed." : run.error),
        stages:
          isTerminal(event.status) && event.status !== "done"
            ? run.stages.map((s) => (s.status === "active" ? { ...s, status: "done", endedAt: event.at } : s))
            : run.stages,
        updatedAt,
      };
    }
    case "stage": {
      const idx = run.stages.findIndex((s) => s.id === event.stage);
      const prev = idx >= 0 ? run.stages[idx] : undefined;
      // Never move a finished stage back to active (retries, out-of-order parallel groups).
      const status: StageStatus = prev?.status === "done" ? "done" : event.status;
      const next: RunStage = {
        id: event.stage,
        label: prev?.status === "done" && event.status === "active" ? prev.label : event.label,
        status,
        startedAt: prev?.startedAt ?? event.at,
        endedAt: status === "done" ? prev?.endedAt ?? event.at : undefined,
      };
      const stages = idx >= 0 ? run.stages.map((s, i) => (i === idx ? next : s)) : [...run.stages, next];
      return {
        ...run,
        status: run.status === "queued" ? "running" : run.status,
        stages,
        counts: event.counts ? { ...run.counts, ...event.counts } : run.counts,
        updatedAt,
      };
    }
    case "sources":
      return { ...run, sources: event.sources, counts: { ...run.counts, sources: event.sources.length }, updatedAt };
    case "draft":
      // Parallel groups can land out of order; keep the draft that covers the most parts.
      if (event.parts.length < run.draftParts.length) return { ...run, updatedAt };
      return { ...run, draft: event.markdown, draftParts: event.parts, updatedAt };
    case "memo":
      return { ...run, memo: event.markdown, draft: event.markdown, updatedAt };
  }
}

export function summarizeRun(run: ResearchRun): ResearchRunSummary {
  const { id, mode, subject, status, createdAt, updatedAt } = run;
  return { id, mode, subject, status, createdAt, updatedAt };
}

// ── Legacy text protocol (POST /api/atlas/chat report mode, scripts/eval-live.mjs) ──

export const PROGRESS_PREFIX = "§§P";
export const SOURCES_PREFIX = "§§S";

/** One event in the chat route's old format: "§§P{json}" lines, one "§§S[json]" line, then memo text. */
export function toLegacyChunk(event: RunEvent): string {
  switch (event.type) {
    case "stage":
      return `${PROGRESS_PREFIX}${JSON.stringify({ stage: event.stage, label: event.label, status: event.status })}\n`;
    case "sources":
      return `${SOURCES_PREFIX}${JSON.stringify(event.sources)}\n`;
    case "memo":
      return event.markdown;
    case "status":
      if (event.status === "failed") return `\n\nResearch pipeline error: ${event.error ?? "Unknown error"}`;
      if (event.status === "canceled") return "\n\nThe report was canceled.";
      return "";
    case "draft":
      return "";
  }
}

// ── Stage catalogue and ETA ────────────────────────────────────────────────

/** Labels for stages that have not started yet, and typical durations (ms) from live evals. */
export const STAGE_CATALOGUE: Record<string, { label: string; typicalMs: [number, number] }> = {
  search_plan: { label: "Plan the searches", typicalMs: [3_000, 10_000] },
  source_gathering: { label: "Search the web, filings and data sets", typicalMs: [8_000, 25_000] },
  page_extraction: { label: "Read the best pages", typicalMs: [8_000, 25_000] },
  source_ranking: { label: "Rank the sources", typicalMs: [0, 2_000] },
  fact_ledger: { label: "Extract verified facts", typicalMs: [15_000, 45_000] },
  gap_filling: { label: "Fill thin sections", typicalMs: [15_000, 60_000] },
  operating_library: { label: "Check the operating library", typicalMs: [1_000, 5_000] },
  judgment: { label: "Form the investment view", typicalMs: [25_000, 60_000] },
  evidence: { label: "Write the evidence sections", typicalMs: [40_000, 90_000] },
  synthesis: { label: "Write the memo", typicalMs: [60_000, 150_000] },
};

export function defaultPlan(split: boolean): string[] {
  return [
    "search_plan",
    "source_gathering",
    "page_extraction",
    "source_ranking",
    "fact_ledger",
    "gap_filling",
    "operating_library",
    ...(split ? ["judgment", "evidence"] : ["synthesis"]),
  ];
}

export interface RunEta {
  lowMs: number;
  highMs: number;
  /** The current stage has run past its typical upper bound. */
  overdue: boolean;
}

/**
 * Remaining-time range from the stage plan: unfinished stages contribute their typical range,
 * the active one minus the time it has already spent. Stages a later stage has overtaken were
 * skipped (the gap round is optional) and count as zero. Null once the run is finished.
 */
export function estimateRemaining(run: ResearchRun, now: number): RunEta | null {
  if (isTerminal(run.status)) return null;
  let lowMs = 0;
  let highMs = 0;
  let overdue = false;
  for (const view of stageTimeline(run)) {
    if (view.status === "done" || view.status === "skipped") continue;
    const typical = STAGE_CATALOGUE[view.id]?.typicalMs ?? [0, 0];
    if (view.status === "active") {
      const spent = Math.max(0, now - view.startedAt);
      if (spent > typical[1]) overdue = true;
      lowMs += Math.max(0, typical[0] - spent);
      highMs += Math.max(5_000, typical[1] - spent);
    } else {
      lowMs += typical[0];
      highMs += typical[1];
    }
  }
  return { lowMs, highMs, overdue };
}

export type StageView = RunStage | { id: string; label: string; status: "pending" | "skipped" };

/** The plan with what has happened so far: started stages as recorded, the rest pending or skipped. */
export function stageTimeline(run: ResearchRun): StageView[] {
  const seen = new Map(run.stages.map((s) => [s.id, s]));
  const lastSeenIndex = run.plan.reduce((acc, id, i) => (seen.has(id) ? i : acc), -1);
  const planned: StageView[] = run.plan.map((id, i) => {
    const stage = seen.get(id);
    if (stage) return stage;
    const label = STAGE_CATALOGUE[id]?.label ?? id;
    return { id, label, status: i < lastSeenIndex || isTerminal(run.status) ? "skipped" : "pending" };
  });
  const extra = run.stages.filter((s) => !run.plan.includes(s.id));
  return [...planned, ...extra];
}

/** 0..1, weighted by each stage's typical duration so the bar moves at an honest pace. */
export function progressFraction(run: ResearchRun, now: number): number {
  if (run.status === "done") return 1;
  const mid = (id: string) => {
    const [lo, hi] = STAGE_CATALOGUE[id]?.typicalMs ?? [1_000, 1_000];
    return (lo + hi) / 2 || 1_000;
  };
  let total = 0;
  let done = 0;
  for (const view of stageTimeline(run)) {
    const weight = mid(view.id);
    total += weight;
    if (view.status === "done" || view.status === "skipped") done += weight;
    else if (view.status === "active") done += Math.min(weight * 0.9, Math.max(0, now - view.startedAt));
  }
  return total > 0 ? Math.min(0.99, done / total) : 0;
}

export function formatEta(eta: RunEta | null): string {
  if (!eta) return "";
  if (eta.highMs <= 15_000) return eta.overdue ? "Finishing up, taking longer than usual" : "Finishing up";
  if (eta.highMs < 60_000) return "Under a minute left";
  const low = Math.max(1, Math.floor(eta.lowMs / 60_000));
  const high = Math.max(low + 1, Math.ceil(eta.highMs / 60_000));
  return `About ${low}–${high} min left`;
}

export function formatElapsed(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

/** "52 sources, 214 facts, 3 gaps filled", omitting what is not known yet. */
export function formatCounts(counts: RunCounts): string {
  const parts: string[] = [];
  const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
  if (counts.sources !== undefined) parts.push(plural(counts.sources, "source", "sources"));
  else if (counts.candidates !== undefined) parts.push(plural(counts.candidates, "candidate", "candidates"));
  if (counts.facts !== undefined) parts.push(plural(counts.facts, "fact", "facts"));
  if (counts.gapsFilled !== undefined) parts.push(`${counts.gapsFilled} ${counts.gapsFilled === 1 ? "gap" : "gaps"} filled`);
  if (counts.exhibits) parts.push(plural(counts.exhibits, "data exhibit", "data exhibits"));
  return parts.join(", ");
}
