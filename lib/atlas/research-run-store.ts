/**
 * Run snapshots for the leave-and-come-back experience.
 *
 * Writes go to an in-process map (always) and to Supabase `atlas_research_runs` when
 * SUPABASE_URL / SUPABASE_SERVICE_KEY are set and the table exists. A missing table or a failed
 * request is logged once and the map keeps working, which is enough for `next dev` (one process).
 * The workflow's durable event stream stays the source of truth for a live run; this store is what
 * the sidebar lists and what a finished run loads from.
 */
import {
  applyRunEvent,
  createRun,
  summarizeRun,
  type ReportMode,
  type ResearchRun,
  type ResearchRunSummary,
  type RunEvent,
} from "./research-run";

const TABLE = "atlas_research_runs";
const MAX_MEMORY_RUNS = 200;
const TABLE_RETRY_MS = 5 * 60_000;

type Row = {
  id: string;
  mode: string;
  subject: string;
  deal_id: string | null;
  status: string;
  plan: string[] | null;
  stages: ResearchRun["stages"] | null;
  counts: ResearchRun["counts"] | null;
  sources: ResearchRun["sources"] | null;
  draft: string | null;
  draft_parts: string[] | null;
  memo: string | null;
  error: string | null;
  created_at: string;
  updated_at: string;
};

const globalStore = globalThis as typeof globalThis & {
  __bridgeiqRuns?: Map<string, ResearchRun>;
  __bridgeiqRunTable?: { unavailableUntil: number };
};

function memory(): Map<string, ResearchRun> {
  globalStore.__bridgeiqRuns ??= new Map();
  return globalStore.__bridgeiqRuns;
}

function tableState() {
  globalStore.__bridgeiqRunTable ??= { unavailableUntil: 0 };
  return globalStore.__bridgeiqRunTable;
}

function supabase() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_KEY;
  if (!url || !key) return null;
  if (Date.now() < tableState().unavailableUntil) return null;
  return { url, key };
}

function markUnavailable(reason: string) {
  const state = tableState();
  if (state.unavailableUntil < Date.now()) {
    console.warn(`[research-runs] Supabase ${TABLE} unavailable (${reason}); using in-memory runs.`);
  }
  state.unavailableUntil = Date.now() + TABLE_RETRY_MS;
}

async function rest(path: string, init: RequestInit = {}): Promise<Response | null> {
  const e = supabase();
  if (!e) return null;
  try {
    const res = await fetch(`${e.url}/rest/v1/${path}`, {
      ...init,
      headers: {
        apikey: e.key,
        Authorization: `Bearer ${e.key}`,
        "Content-Type": "application/json",
        ...((init.headers as Record<string, string>) ?? {}),
      },
      signal: AbortSignal.timeout(8_000),
    });
    if (!res.ok) {
      // 404 (PGRST205): the migration has not been applied; 401/403 or 5xx: misconfigured or down.
      // Back off for a while. Other 4xx are a bad row: log it and keep the table in use.
      if (res.status === 404 || res.status === 401 || res.status === 403 || res.status >= 500) {
        markUnavailable(`HTTP ${res.status}`);
      } else {
        console.warn(`[research-runs] ${TABLE} request rejected (HTTP ${res.status})`);
      }
      return null;
    }
    return res;
  } catch (error) {
    markUnavailable(error instanceof Error ? error.message : "request failed");
    return null;
  }
}

export function toRow(run: ResearchRun): Row {
  return {
    id: run.id,
    mode: run.mode,
    subject: run.subject,
    deal_id: run.dealId,
    status: run.status,
    plan: run.plan,
    stages: run.stages,
    counts: run.counts,
    sources: run.sources,
    draft: run.draft,
    draft_parts: run.draftParts,
    memo: run.memo,
    error: run.error,
    created_at: new Date(run.createdAt).toISOString(),
    updated_at: new Date(run.updatedAt).toISOString(),
  };
}

export function fromRow(row: Partial<Row> & Pick<Row, "id" | "mode" | "subject" | "status">): ResearchRun {
  const base = createRun({
    id: row.id,
    mode: row.mode as ReportMode,
    subject: row.subject,
    dealId: row.deal_id ?? null,
    createdAt: row.created_at ? Date.parse(row.created_at) : Date.now(),
  });
  return {
    ...base,
    status: row.status as ResearchRun["status"],
    plan: row.plan ?? base.plan,
    stages: row.stages ?? [],
    counts: row.counts ?? {},
    sources: row.sources ?? [],
    draft: row.draft ?? null,
    draftParts: row.draft_parts ?? [],
    memo: row.memo ?? null,
    error: row.error ?? null,
    updatedAt: row.updated_at ? Date.parse(row.updated_at) : base.createdAt,
  };
}

function remember(run: ResearchRun) {
  const map = memory();
  map.delete(run.id);
  map.set(run.id, run);
  while (map.size > MAX_MEMORY_RUNS) map.delete(map.keys().next().value as string);
}

export async function saveRun(run: ResearchRun, options: { onlyIfMissing?: boolean } = {}): Promise<void> {
  if (!options.onlyIfMissing || !memory().has(run.id)) remember(run);
  await rest(`${TABLE}?on_conflict=id`, {
    method: "POST",
    headers: {
      Prefer: `resolution=${options.onlyIfMissing ? "ignore" : "merge"}-duplicates,return=minimal`,
    },
    body: JSON.stringify(toRow(run)),
  });
}

export async function getRunRecord(id: string): Promise<ResearchRun | null> {
  const res = await rest(`${TABLE}?id=eq.${encodeURIComponent(id)}&select=*&limit=1`);
  if (res) {
    try {
      const rows = (await res.json()) as Row[];
      if (rows[0]) return fromRow(rows[0]);
    } catch {
      // fall through to memory
    }
  }
  return memory().get(id) ?? null;
}

export async function listRunRecords(limit = 20): Promise<ResearchRunSummary[]> {
  const byId = new Map<string, ResearchRunSummary>();
  for (const run of memory().values()) byId.set(run.id, summarizeRun(run));
  const res = await rest(
    `${TABLE}?select=id,mode,subject,status,created_at,updated_at&order=created_at.desc&limit=${limit}`
  );
  if (res) {
    try {
      const rows = (await res.json()) as Row[];
      for (const row of rows) {
        const summary = summarizeRun(fromRow(row));
        const local = byId.get(row.id);
        // The in-process copy can be fresher than the table while a run is writing.
        if (!local || local.updatedAt <= summary.updatedAt) byId.set(row.id, summary);
      }
    } catch {
      // keep memory results
    }
  }
  return [...byId.values()].sort((a, b) => b.createdAt - a.createdAt).slice(0, limit);
}

/**
 * Fold events into the stored snapshot (creating it from `seed` if absent) and save it.
 * Read-modify-write: two parallel writers can drop each other's intermediate update, which the
 * final memo event repairs; the live view reads the append-only stream, not this snapshot.
 */
export async function recordRunEvents(
  seed: { id: string; mode: ReportMode; subject: string; dealId: string | null; createdAt: number },
  events: RunEvent[]
): Promise<ResearchRun> {
  const current = (await getRunRecord(seed.id)) ?? createRun(seed);
  const next = events.reduce(applyRunEvent, current);
  await saveRun(next);
  return next;
}
