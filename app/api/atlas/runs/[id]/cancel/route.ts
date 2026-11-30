import { NextResponse } from "next/server";
import { cancelResearchRun } from "@/lib/atlas/research-run-server";
import { isRunId } from "@/lib/atlas/research-run";

export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isRunId(id)) return NextResponse.json({ error: "Invalid run id" }, { status: 400 });
  try {
    const run = await cancelResearchRun(id);
    if (!run) return NextResponse.json({ error: "Run not found" }, { status: 404 });
    return NextResponse.json({ run });
  } catch (error) {
    console.error("[research-runs] cancel failed", error);
    return NextResponse.json({ error: "Could not cancel the report." }, { status: 502 });
  }
}
