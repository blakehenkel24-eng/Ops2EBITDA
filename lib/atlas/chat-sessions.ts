/**
 * Chat sessions and the merged history list (chats + report runs). Pure helpers plus the
 * localStorage reads and writes; no React. Client-safe.
 */
import type { HistoryItem } from "./history";
import type { ReportMode, ResearchRunSummary } from "./research-run";

export const SESSIONS_STORAGE_KEY = "atlas-iq-chat-history";
export const OVERRIDES_STORAGE_KEY = "bridgeiq-history-overrides";
const MAX_SESSIONS = 40;

/** A saved thread. `id` equals the run id when the thread grew from a report. */
export interface ChatSession<M = unknown> {
  id: string;
  title: string;
  /** The title came from the titling call (or the user) and should not be re-derived. */
  titled?: boolean;
  preview: string;
  updatedAt: number;
  messages: M[];
  /** Set when the thread is a finished report, so history keeps it as a report. */
  report?: { mode: ReportMode };
}

/** Per-item edits that also apply to report runs, whose records live on the server. */
export interface HistoryOverride {
  title?: string;
  pinned?: boolean;
  deleted?: boolean;
}
export type HistoryOverrides = Record<string, HistoryOverride>;

// ── Titles ──────────────────────────────────────────────────────────────

const FILLER = /^(?:please\s+|can you\s+|could you\s+|help me\s+|i want to\s+|i'd like to\s+|tell me\s+|quick:?\s+)+/i;

/** Clean free text for a list label: no markdown, no protocol, one line. */
export function cleanHistoryText(text: string): string {
  return text
    .replace(/^\[mode:(?:market|company)]\s*/, "")
    .replace(/§§[A-Z][^\n]*\n?/g, "")
    .replace(/[*_`>#]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** A usable title straight from the question, used until (or instead of) the titling call. */
export function deriveThreadTitle(question: string, max = 48): string {
  let text = cleanHistoryText(question).replace(FILLER, "").replace(/[?.!]+$/, "").trim();
  if (!text) return "New chat";
  if (text.startsWith("/")) {
    const [command, ...rest] = text.slice(1).split(" ");
    text = rest.length ? `${capitalize(command)}: ${rest.join(" ")}` : capitalize(command);
  }
  text = capitalize(text);
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  const space = cut.lastIndexOf(" ");
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).replace(/[,:;]$/, "")}…`;
}

/** Tidy a model-written title; empty when it is unusable. */
export function cleanThreadTitle(raw: string): string {
  const line = raw
    .split("\n")
    .map((l) => l.trim())
    .find(Boolean);
  if (!line) return "";
  const title = line
    .replace(/^title:\s*/i, "")
    .replace(/^["'“”‘’`*]+|["'“”‘’`*]+$/g, "")
    .replace(/\s+[—–-]\s+/g, ": ")
    .replace(/[.!?]+$/, "")
    .trim();
  if (!title || title.length > 64) return "";
  return title;
}

function capitalize(text: string) {
  return text ? text[0].toUpperCase() + text.slice(1) : text;
}

// ── Storage ─────────────────────────────────────────────────────────────

export function readSessions<M>(): ChatSession<M>[] {
  if (typeof window === "undefined") return [];
  try {
    const parsed = JSON.parse(window.localStorage.getItem(SESSIONS_STORAGE_KEY) || "[]");
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (s): s is ChatSession<M> =>
          typeof s?.id === "string" &&
          typeof s?.title === "string" &&
          typeof s?.preview === "string" &&
          Number.isFinite(s?.updatedAt) &&
          Array.isArray(s?.messages)
      )
      .sort((a, b) => b.updatedAt - a.updatedAt);
  } catch {
    return [];
  }
}

export function writeSessions<M>(sessions: ChatSession<M>[]) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(SESSIONS_STORAGE_KEY, JSON.stringify(sessions.slice(0, MAX_SESSIONS)));
  } catch {
    // History is a convenience; a full or blocked store must not break chat.
  }
}

/** Put `session` first, keeping the list sorted and capped. */
export function upsertSession<M>(sessions: ChatSession<M>[], session: ChatSession<M>): ChatSession<M>[] {
  return [session, ...sessions.filter((s) => s.id !== session.id)]
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .slice(0, MAX_SESSIONS);
}

export function readOverrides(): HistoryOverrides {
  if (typeof window === "undefined") return {};
  try {
    const parsed = JSON.parse(window.localStorage.getItem(OVERRIDES_STORAGE_KEY) || "{}");
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? (parsed as HistoryOverrides) : {};
  } catch {
    return {};
  }
}

export function writeOverrides(overrides: HistoryOverrides) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(OVERRIDES_STORAGE_KEY, JSON.stringify(overrides));
  } catch {
    // ignore
  }
}

export function patchOverride(overrides: HistoryOverrides, id: string, patch: HistoryOverride): HistoryOverrides {
  const next = { ...overrides[id], ...patch };
  if (!next.title) delete next.title;
  if (!next.pinned) delete next.pinned;
  if (!next.deleted) delete next.deleted;
  const out = { ...overrides };
  if (Object.keys(next).length) out[id] = next;
  else delete out[id];
  return out;
}

// ── Merged history ──────────────────────────────────────────────────────

function subjectKey(mode: string, subject: string) {
  return `${mode}:${subject.trim().toLowerCase().replace(/\s+/g, " ")}`;
}

/**
 * One list for the drawer: report runs (with live status) and chat threads. A thread that grew
 * from a report is listed once, as the report. Overrides rename, pin or hide items.
 */
export function buildHistoryItems<M>(
  sessions: ChatSession<M>[],
  runs: ResearchRunSummary[],
  overrides: HistoryOverrides
): HistoryItem[] {
  const sessionById = new Map(sessions.map((s) => [s.id, s]));
  const visibleRuns = runs.filter((r) => !overrides[r.id]?.deleted);
  const runCounts = new Map<string, number>();
  for (const run of visibleRuns) {
    const key = subjectKey(run.mode, run.subject);
    runCounts.set(key, (runCounts.get(key) ?? 0) + 1);
  }

  const items: HistoryItem[] = [];
  const listed = new Set<string>();
  const shownSubjects = new Set<string>();
  // Newest first, so a repeated subject is listed once (as its latest run, with the run count).
  // Pinned or renamed runs stay listed on their own because the user singled them out.
  const activity = (run: ResearchRunSummary) => Math.max(run.updatedAt, sessionById.get(run.id)?.updatedAt ?? 0);
  for (const run of [...visibleRuns].sort((a, b) => activity(b) - activity(a))) {
    const session = sessionById.get(run.id);
    const key = subjectKey(run.mode, run.subject);
    const singledOut = Boolean(overrides[run.id]?.pinned || overrides[run.id]?.title);
    if (shownSubjects.has(key) && !singledOut) {
      listed.add(run.id);
      continue;
    }
    if (!singledOut) shownSubjects.add(key);
    const count = runCounts.get(key) ?? 1;
    items.push({
      id: run.id,
      kind: "report",
      title: overrides[run.id]?.title || run.subject || "Untitled report",
      mode: run.mode,
      status: run.status,
      updatedAt: Math.max(run.updatedAt, session?.updatedAt ?? 0),
      pinned: Boolean(overrides[run.id]?.pinned),
      ...(count > 1 ? { runCount: count } : {}),
    });
    listed.add(run.id);
  }
  for (const session of sessions) {
    if (listed.has(session.id) || overrides[session.id]?.deleted) continue;
    items.push({
      id: session.id,
      kind: session.report ? "report" : "chat",
      title: overrides[session.id]?.title || session.title,
      ...(session.report ? { mode: session.report.mode, status: "done" as const } : {}),
      updatedAt: session.updatedAt,
      pinned: Boolean(overrides[session.id]?.pinned),
    });
  }
  return items.sort((a, b) => b.updatedAt - a.updatedAt);
}

// ── Following a run in the full-page URL ────────────────────────────────

/** `href` with `?run=` set to `id` (or removed), other params and the hash kept. */
export function withRunParam(href: string, id: string | null): string {
  const url = new URL(href);
  if (id) url.searchParams.set("run", id);
  else url.searchParams.delete("run");
  return url.toString();
}

/**
 * Point the address bar at the followed run. The state must be null, not `history.state`:
 * Next.js treats a state carrying its own `__NA` marker as an internal write and skips telling
 * the router, which then restores its stale URL on the next update and drops `?run=`.
 */
export function syncRunParam(
  id: string | null,
  win: Pick<Window, "location"> & { history: Pick<History, "replaceState"> } = window
) {
  const next = withRunParam(win.location.href, id);
  if (next !== win.location.href) win.history.replaceState(null, "", next);
}
