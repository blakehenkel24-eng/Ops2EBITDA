/**
 * Pure helpers for the desk history list and the Continue row: date grouping,
 * search and relative time. No React, no clock reads (callers pass `now`).
 */

export type HistoryStatus = "queued" | "running" | "done" | "failed" | "canceled";

export interface HistoryItem {
  id: string;
  kind: "chat" | "report";
  title: string;
  mode?: "market" | "company";
  status?: HistoryStatus;
  updatedAt: number;
  pinned?: boolean;
  runCount?: number;
}

export type HistoryGroupId = "pinned" | "today" | "yesterday" | "week" | "older";

export interface HistoryGroup {
  id: HistoryGroupId;
  label: string;
  items: HistoryItem[];
}

export const HISTORY_GROUP_LABELS: Record<HistoryGroupId, string> = {
  pinned: "Pinned",
  today: "Today",
  yesterday: "Yesterday",
  week: "Previous 7 days",
  older: "Older",
};

const GROUP_ORDER: HistoryGroupId[] = ["pinned", "today", "yesterday", "week", "older"];
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

function startOfDay(ts: number): number {
  const d = new Date(ts);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

/** Calendar days between two timestamps in local time (0 = same day). */
function dayDiff(now: number, ts: number): number {
  return Math.round((startOfDay(now) - startOfDay(ts)) / 86_400_000);
}

export function historyGroupFor(item: HistoryItem, now: number): HistoryGroupId {
  if (item.pinned) return "pinned";
  const diff = dayDiff(now, item.updatedAt);
  if (diff <= 0) return "today";
  if (diff === 1) return "yesterday";
  if (diff <= 7) return "week";
  return "older";
}

/** Groups newest first inside each group; empty groups are dropped. */
export function groupHistory(items: HistoryItem[], now: number): HistoryGroup[] {
  const buckets = new Map<HistoryGroupId, HistoryItem[]>();
  for (const item of items) {
    const id = historyGroupFor(item, now);
    const list = buckets.get(id);
    if (list) list.push(item);
    else buckets.set(id, [item]);
  }
  return GROUP_ORDER.flatMap((id) => {
    const list = buckets.get(id);
    if (!list?.length) return [];
    return [{ id, label: HISTORY_GROUP_LABELS[id], items: [...list].sort((a, b) => b.updatedAt - a.updatedAt) }];
  });
}

export function modeLabel(item: Pick<HistoryItem, "kind" | "mode">): string {
  if (item.kind === "chat") return "Ask";
  return item.mode === "company" ? "Company" : "Market";
}

export function statusLabel(status: HistoryStatus | undefined): string {
  switch (status) {
    case "queued":
      return "Queued";
    case "running":
      return "Running";
    case "done":
      return "Ready";
    case "failed":
      return "Failed";
    case "canceled":
      return "Canceled";
    default:
      return "";
  }
}

/** Case-insensitive match on every word in the query, across title and mode tag. */
export function filterHistory(items: HistoryItem[], query: string): HistoryItem[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return items;
  return items.filter((item) => {
    const haystack = `${item.title} ${modeLabel(item)} ${item.kind === "report" ? "report" : "chat"}`.toLowerCase();
    return words.every((w) => haystack.includes(w));
  });
}

/** Short, quiet relative time: "just now", "5 min ago", "3 h ago", "Yesterday", "4 d ago", "Nov 12". */
export function relativeTime(ts: number, now: number): string {
  const delta = now - ts;
  if (delta < MINUTE) return "just now";
  if (delta < HOUR) return `${Math.floor(delta / MINUTE)} min ago`;
  const diff = dayDiff(now, ts);
  if (diff <= 0) return `${Math.floor(delta / HOUR)} h ago`;
  if (diff === 1) return "Yesterday";
  if (diff <= 7) return `${diff} d ago`;
  const d = new Date(ts);
  const month = d.toLocaleString("en-US", { month: "short" });
  const sameYear = d.getFullYear() === new Date(now).getFullYear();
  return sameYear ? `${month} ${d.getDate()}` : `${month} ${d.getDate()}, ${d.getFullYear()}`;
}

/** The latest reports first, for the Continue row. Running work leads. */
export function continueCandidates(items: HistoryItem[], limit = 3): HistoryItem[] {
  return [...items]
    .filter((i) => i.kind === "report")
    .sort((a, b) => {
      const ar = a.status === "running" || a.status === "queued" ? 1 : 0;
      const br = b.status === "running" || b.status === "queued" ? 1 : 0;
      return br - ar || b.updatedAt - a.updatedAt;
    })
    .slice(0, limit);
}
