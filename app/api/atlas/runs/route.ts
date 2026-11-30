import { NextResponse } from "next/server";
import { isUuid } from "@/lib/atlas/deal";
import { listRunRecords } from "@/lib/atlas/research-run-store";
import { startResearchRun } from "@/lib/atlas/research-run-server";

const MAX_SUBJECT_CHARS = 300;

/** Recent report runs for the sidebar (newest first). */
export async function GET() {
  return NextResponse.json({ runs: await listRunRecords(20) });
}

/** Start a durable report run. Returns at once; follow it at /api/atlas/runs/:id/stream. */
export async function POST(req: Request) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Request body must be valid JSON." }, { status: 400 });
  }
  const input = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
  const mode = input.mode === "market" || input.mode === "company" ? input.mode : null;
  const subject = typeof input.subject === "string" ? input.subject.trim() : "";
  const dealId = typeof input.dealId === "string" && isUuid(input.dealId) ? input.dealId : null;
  if (!mode) return NextResponse.json({ error: "mode must be market or company." }, { status: 400 });
  if (!subject || subject.length > MAX_SUBJECT_CHARS) {
    return NextResponse.json({ error: `subject must be 1 to ${MAX_SUBJECT_CHARS} characters.` }, { status: 400 });
  }

  try {
    const run = await startResearchRun({ mode, subject, dealId });
    return NextResponse.json({ run }, { status: 201 });
  } catch (error) {
    console.error("[research-runs] start failed", error);
    return NextResponse.json({ error: "Could not start the report. Try again." }, { status: 502 });
  }
}
