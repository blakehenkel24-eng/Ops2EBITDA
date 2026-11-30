/**
 * Server entry points for research runs: start, read, cancel. Used by app/api/atlas/runs/** and
 * by the report branch of app/api/atlas/chat (which replays the run in the legacy stream format).
 */
import { getRun, start } from "workflow/api";
import { researchRunWorkflow } from "./workflows/research-run";
import { getRunRecord, recordRunEvents, saveRun } from "./research-run-store";
import { createRun, isTerminal, type ReportMode, type ResearchRun, type RunEvent, type RunStatus } from "./research-run";

export async function startResearchRun(options: {
  mode: ReportMode;
  subject: string;
  dealId: string | null;
  history?: { role: string; content: string }[];
}): Promise<ResearchRun> {
  const createdAt = Date.now();
  const run = await start(researchRunWorkflow, [
    {
      mode: options.mode,
      subject: options.subject,
      dealId: options.dealId,
      history: options.history ?? [],
      createdAt,
    },
  ]);
  const record = createRun({ id: run.runId, mode: options.mode, subject: options.subject, dealId: options.dealId, createdAt });
  // The first step may already have written a fuller snapshot; never overwrite it.
  await saveRun(record, { onlyIfMissing: true });
  return record;
}

const WORKFLOW_STATUS: Record<string, RunStatus> = {
  pending: "queued",
  running: "running",
  completed: "done",
  failed: "failed",
  cancelled: "canceled",
};

/** Snapshot from the store; if the store lost it (in-memory after a restart), a bare record from the workflow. */
export async function getResearchRun(id: string): Promise<ResearchRun | null> {
  const record = await getRunRecord(id);
  if (record) return record;
  try {
    const run = getRun(id);
    if (!(await run.exists)) return null;
    const status = WORKFLOW_STATUS[await run.status] ?? "running";
    return { ...createRun({ id, mode: "market", subject: "", createdAt: (await run.createdAt).getTime() }), status };
  } catch {
    return null;
  }
}

/** The run's durable event stream from `startIndex`; ends when the run finishes. */
export function readRunEvents(id: string, startIndex = 0): ReadableStream<RunEvent> {
  return getRun(id).getReadable<RunEvent>({ startIndex });
}

export async function cancelResearchRun(id: string): Promise<ResearchRun | null> {
  const record = await getResearchRun(id);
  if (!record) return null;
  if (isTerminal(record.status)) return record;

  const run = getRun(id);
  await run.cancel({ cancelReason: "Canceled from Bridge" });
  const event: RunEvent = { type: "status", status: "canceled", at: Date.now() };
  // Steps never get to close the stream of a cancelled run, so do it here for any reader.
  try {
    const writer = run.getWritable<RunEvent>().getWriter();
    await writer.write(event);
    await writer.close();
  } catch (error) {
    console.warn("[research-runs] could not close cancelled stream", error instanceof Error ? error.message : error);
  }
  return recordRunEvents(
    { id, mode: record.mode, subject: record.subject, dealId: record.dealId, createdAt: record.createdAt },
    [event]
  );
}
