/**
 * Answer feedback storage. Writes go to an in-process list (always, capped) and to Supabase
 * `atlas_feedback` when SUPABASE_URL / SUPABASE_SERVICE_KEY are set and the table exists
 * (supabase/migrations/0004_atlas_feedback.sql). A missing table or failed request backs off for
 * a while and the list keeps working, the same pattern as lib/atlas/research-run-store.ts.
 */
import { FEEDBACK_REASON_IDS } from "@/lib/atlas/answer-view";

const TABLE = "atlas_feedback";
const MAX_MEMORY_ROWS = 500;
const TABLE_RETRY_MS = 5 * 60_000;
const MAX_NOTE_CHARS = 1000;
const MAX_EXCERPT_CHARS = 600;
const MAX_SUBJECT_CHARS = 300;

export interface FeedbackRecord {
  verdict: "up" | "down";
  reasons: string[];
  note: string | null;
  kind: "chat" | "report";
  mode: "market" | "company" | null;
  subject: string | null;
  excerpt: string | null;
  runId: string | null;
  createdAt: number;
}

const globalStore = globalThis as typeof globalThis & {
  __bridgeiqFeedback?: FeedbackRecord[];
  __bridgeiqFeedbackTable?: { unavailableUntil: number };
};

function memory(): FeedbackRecord[] {
  globalStore.__bridgeiqFeedback ??= [];
  return globalStore.__bridgeiqFeedback;
}

function tableState() {
  globalStore.__bridgeiqFeedbackTable ??= { unavailableUntil: 0 };
  return globalStore.__bridgeiqFeedbackTable;
}

const text = (value: unknown, max: number): string | null => {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed ? trimmed.slice(0, max) : null;
};

/** Validate a request body. Returns the record, or an error message saying what to fix. */
export function parseFeedback(body: unknown, now = Date.now()): { ok: true; record: FeedbackRecord } | { ok: false; error: string } {
  const input = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
  if (input.verdict !== "up" && input.verdict !== "down") return { ok: false, error: "verdict must be up or down." };
  const rawReasons = input.reasons ?? [];
  if (!Array.isArray(rawReasons) || rawReasons.some((r) => typeof r !== "string" || !FEEDBACK_REASON_IDS.includes(r))) {
    return { ok: false, error: `reasons must be a list of: ${FEEDBACK_REASON_IDS.join(", ")}.` };
  }
  return {
    ok: true,
    record: {
      verdict: input.verdict,
      reasons: [...new Set(rawReasons as string[])],
      note: text(input.note, MAX_NOTE_CHARS),
      kind: input.kind === "report" ? "report" : "chat",
      mode: input.mode === "market" || input.mode === "company" ? input.mode : null,
      subject: text(input.subject, MAX_SUBJECT_CHARS),
      excerpt: text(input.excerpt, MAX_EXCERPT_CHARS),
      runId: typeof input.runId === "string" && /^[\w-]{1,80}$/.test(input.runId) ? input.runId : null,
      createdAt: now,
    },
  };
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
    console.warn(`[feedback] Supabase ${TABLE} unavailable (${reason}); keeping feedback in memory.`);
  }
  state.unavailableUntil = Date.now() + TABLE_RETRY_MS;
}

/** Save feedback. Returns where it landed; memory always succeeds. */
export async function saveFeedback(record: FeedbackRecord): Promise<"table" | "memory"> {
  const list = memory();
  list.push(record);
  if (list.length > MAX_MEMORY_ROWS) list.splice(0, list.length - MAX_MEMORY_ROWS);

  const env = supabase();
  if (!env) return "memory";
  try {
    const res = await fetch(`${env.url}/rest/v1/${TABLE}`, {
      method: "POST",
      headers: {
        apikey: env.key,
        Authorization: `Bearer ${env.key}`,
        "Content-Type": "application/json",
        Prefer: "return=minimal",
      },
      body: JSON.stringify({
        run_id: record.runId,
        kind: record.kind,
        mode: record.mode,
        subject: record.subject,
        verdict: record.verdict,
        reasons: record.reasons,
        note: record.note,
        excerpt: record.excerpt,
        created_at: new Date(record.createdAt).toISOString(),
      }),
      signal: AbortSignal.timeout(8_000),
    });
    if (res.ok) return "table";
    if (res.status === 404 || res.status === 401 || res.status === 403 || res.status >= 500) {
      markUnavailable(`HTTP ${res.status}`);
    } else {
      console.warn(`[feedback] ${TABLE} insert rejected (HTTP ${res.status})`);
    }
  } catch (error) {
    markUnavailable(error instanceof Error ? error.message : "request failed");
  }
  return "memory";
}

/** Recent feedback held in this process, newest first. */
export function recentFeedback(limit = 50): FeedbackRecord[] {
  return memory().slice(-limit).reverse();
}
