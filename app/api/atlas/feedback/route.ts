import { NextResponse } from "next/server";
import { parseFeedback, saveFeedback } from "./feedback-store";

/** Record a thumbs up or down (with reasons) on a chat answer or report. */
export async function POST(req: Request) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Request body must be valid JSON." }, { status: 400 });
  }
  const parsed = parseFeedback(body);
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });
  const stored = await saveFeedback(parsed.record);
  return NextResponse.json({ ok: true, stored }, { status: 201 });
}
