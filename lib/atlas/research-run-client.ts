"use client";

import { useCallback, useEffect, useState } from "react";
import {
  applyRunEvent,
  createRun,
  isTerminal,
  summarizeRun,
  type ReportMode,
  type ResearchRun,
  type ResearchRunSummary,
  type RunEvent,
} from "./research-run";

const LOCAL_RUNS_KEY = "bridgeiq-research-runs";
const MAX_LOCAL_RUNS = 30;
// A live run emits at least every few seconds; this long without data means the connection died.
const STALL_MS = 90_000;

export type RunConnection = "idle" | "connecting" | "live" | "reconnecting" | "missing";

export async function startRun(input: { mode: ReportMode; subject: string; dealId: string | null }): Promise<ResearchRun> {
  const res = await fetch("/api/atlas/runs", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  const data = (await res.json().catch(() => ({}))) as { run?: ResearchRun; error?: string };
  if (!res.ok || !data.run) throw new Error(data.error || "Could not start the report.");
  rememberLocalRun(summarizeRun(data.run));
  return data.run;
}

export async function cancelRun(id: string): Promise<ResearchRun | null> {
  const res = await fetch(`/api/atlas/runs/${encodeURIComponent(id)}/cancel`, { method: "POST" });
  const data = (await res.json().catch(() => ({}))) as { run?: ResearchRun };
  return data.run ?? null;
}

// ── Local index: this browser's runs, so the sidebar still lists them if the server lost its copy ──

export function readLocalRuns(): ResearchRunSummary[] {
  if (typeof window === "undefined") return [];
  try {
    const parsed = JSON.parse(window.localStorage.getItem(LOCAL_RUNS_KEY) || "[]");
    return Array.isArray(parsed) ? parsed.filter((r) => typeof r?.id === "string" && typeof r?.subject === "string") : [];
  } catch {
    return [];
  }
}

export function rememberLocalRun(summary: ResearchRunSummary) {
  if (typeof window === "undefined") return;
  try {
    const next = [summary, ...readLocalRuns().filter((r) => r.id !== summary.id)].slice(0, MAX_LOCAL_RUNS);
    window.localStorage.setItem(LOCAL_RUNS_KEY, JSON.stringify(next));
  } catch {
    // The local index is a convenience; storage failures must not break research.
  }
}

export function forgetLocalRun(id: string) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(LOCAL_RUNS_KEY, JSON.stringify(readLocalRuns().filter((r) => r.id !== id)));
  } catch {
    // ignore
  }
}

/** Server list first (it knows the latest status); runs only this browser knows about after. */
export function mergeRunLists(server: ResearchRunSummary[], local: ResearchRunSummary[]): ResearchRunSummary[] {
  const byId = new Map(local.map((r) => [r.id, r]));
  for (const r of server) {
    const mine = byId.get(r.id);
    // Keep the local subject if the server only knows the bare workflow record.
    byId.set(r.id, mine && !r.subject ? { ...r, subject: mine.subject, mode: mine.mode } : r);
  }
  return [...byId.values()].sort((a, b) => b.createdAt - a.createdAt);
}

/** Sidebar list: polls quickly while anything is running. */
export function useResearchRunList(enabled: boolean, refreshKey: unknown) {
  const [runs, setRuns] = useState<ResearchRunSummary[]>([]);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    let timer: number | undefined;
    const load = async () => {
      let server: ResearchRunSummary[] = [];
      try {
        const res = await fetch("/api/atlas/runs", { cache: "no-store" });
        if (res.ok) server = ((await res.json()) as { runs?: ResearchRunSummary[] }).runs ?? [];
      } catch {
        // offline: show the local index
      }
      if (cancelled) return;
      const merged = mergeRunLists(server, readLocalRuns());
      setRuns(merged);
      const anyRunning = merged.some((r) => !isTerminal(r.status));
      timer = window.setTimeout(load, anyRunning ? 4_000 : 30_000);
    };
    void load();
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [enabled, refreshKey]);

  return runs;
}

/** Parse NDJSON chunks into events; returns the unparsed tail. */
export function parseEventLines(buffer: string, onEvent: (event: RunEvent) => void): string {
  let idx: number;
  while ((idx = buffer.indexOf("\n")) !== -1) {
    const line = buffer.slice(0, idx).trim();
    buffer = buffer.slice(idx + 1);
    if (!line) continue;
    try {
      onEvent(JSON.parse(line) as RunEvent);
    } catch {
      // skip a malformed line rather than lose the run
    }
  }
  return buffer;
}

const wait = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve) => {
    const t = window.setTimeout(resolve, ms);
    signal.addEventListener("abort", () => {
      window.clearTimeout(t);
      resolve();
    });
  });

/**
 * Follow one run: load its snapshot, then replay its durable event stream from the start and keep
 * reading until it finishes. A dropped connection (tab sleep, function timeout, network) reconnects
 * and replays again, so a reload, a new tab or a later visit all land on the same view.
 */
export function useResearchRun(runId: string | null) {
  const [run, setRun] = useState<ResearchRun | null>(null);
  const [connection, setConnection] = useState<RunConnection>("idle");

  useEffect(() => {
    // With no run the caller ignores `run` (it checks the id), so there is nothing to reset here.
    if (!runId) return;
    const outer = new AbortController();
    const id = encodeURIComponent(runId);

    const follow = async () => {
      for (let attempt = 0; !outer.signal.aborted; attempt += 1) {
        setConnection(attempt === 0 ? "connecting" : "reconnecting");
        let snapshot: ResearchRun | null = null;
        try {
          const res = await fetch(`/api/atlas/runs/${id}`, { signal: outer.signal, cache: "no-store" });
          if (res.status === 404) {
            setConnection("missing");
            return;
          }
          if (res.ok) snapshot = ((await res.json()) as { run: ResearchRun }).run;
        } catch {
          if (outer.signal.aborted) return;
        }
        if (snapshot) {
          setRun((current) => (current && current.id === snapshot!.id && current.updatedAt > snapshot!.updatedAt ? current : snapshot));
          rememberLocalRun(summarizeRun(snapshot));
          if (isTerminal(snapshot.status) && (snapshot.memo || snapshot.status !== "done")) {
            setConnection("idle");
            return;
          }
        }

        // Replay the stream from the first event onto a clean base.
        const attemptAbort = new AbortController();
        const stop = () => attemptAbort.abort();
        outer.signal.addEventListener("abort", stop);
        let stall = window.setTimeout(stop, STALL_MS);
        let state = createRun({
          id: runId,
          mode: snapshot?.mode ?? "market",
          subject: snapshot?.subject ?? "",
          dealId: snapshot?.dealId ?? null,
          createdAt: snapshot?.createdAt,
        });
        try {
          const res = await fetch(`/api/atlas/runs/${id}/stream`, { signal: attemptAbort.signal, cache: "no-store" });
          if (res.ok && res.body) {
            setConnection("live");
            const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
            let buffer = "";
            for (;;) {
              const { done, value } = await reader.read();
              if (done) break;
              window.clearTimeout(stall);
              stall = window.setTimeout(stop, STALL_MS);
              buffer = parseEventLines(buffer + value, (event) => {
                state = applyRunEvent(state, event);
              });
              const next = state;
              setRun(next);
            }
            parseEventLines(`${buffer}\n`, (event) => {
              state = applyRunEvent(state, event);
            });
            setRun(state);
          }
        } catch {
          // dropped: fall through to reconnect
        } finally {
          window.clearTimeout(stall);
          outer.signal.removeEventListener("abort", stop);
        }
        if (isTerminal(state.status)) {
          rememberLocalRun(summarizeRun(state));
          setConnection("idle");
          return;
        }
        await wait(Math.min(10_000, 1_000 * (attempt + 1)), outer.signal);
      }
    };
    void follow();
    return () => outer.abort();
  }, [runId]);

  const markCanceled = useCallback((next: ResearchRun | null) => {
    if (next) setRun(next);
  }, []);

  return { run, connection, markCanceled };
}
