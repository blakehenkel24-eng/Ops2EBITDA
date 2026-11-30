import { NextResponse } from "next/server";
import { getResearchRun } from "@/lib/atlas/research-run-server";
import { isRunId } from "@/lib/atlas/research-run";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isRunId(id)) return NextResponse.json({ error: "Invalid run id" }, { status: 400 });
  const run = await getResearchRun(id);
  if (!run) return NextResponse.json({ error: "Run not found" }, { status: 404 });
  return NextResponse.json({ run });
}
