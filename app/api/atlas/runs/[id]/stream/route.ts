import { isRunId } from "@/lib/atlas/research-run";
import { getResearchRun, readRunEvents } from "@/lib/atlas/research-run-server";

// A reader can stay attached for a whole run; when this function times out the client reconnects.
export const maxDuration = 300;

/**
 * The run's events as NDJSON, replayed from `?startIndex=` (default 0). Ends when the run
 * finishes. Reconnecting from 0 rebuilds the full view, which is how reload and new tabs resume.
 */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isRunId(id)) return Response.json({ error: "Invalid run id" }, { status: 400 });
  const startIndex = Math.max(0, Number(new URL(req.url).searchParams.get("startIndex")) || 0);
  if (!(await getResearchRun(id))) return Response.json({ error: "Run not found" }, { status: 404 });

  const encoder = new TextEncoder();
  const body = readRunEvents(id, startIndex).pipeThrough(
    new TransformStream({
      transform(event, controller) {
        controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
      },
    })
  );
  return new Response(body, {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      "X-Accel-Buffering": "no",
    },
  });
}
