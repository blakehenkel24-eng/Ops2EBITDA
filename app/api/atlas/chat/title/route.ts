import { NextResponse } from "next/server";
import { chatModel, generateAtlasText, utilityReasoning } from "@/lib/atlas/llm";
import { cleanThreadTitle } from "@/lib/atlas/chat-sessions";

const SYSTEM = [
  "You title private equity research threads for an analyst's history list.",
  "Return 2 to 6 words in analyst shorthand naming what the QUESTION asks about, topic first, then the market or company when there is one.",
  'Format examples from other sectors: "Churn drivers: dental DSOs", "Working capital in roll-ups", "Acme Labs: sponsor fit".',
  "No quotes, no trailing punctuation, no dashes, no words like chat, question or analysis.",
].join(" ");

/** One tiny utility call that names a thread from its opening question. */
export async function POST(req: Request) {
  let body: { question?: unknown; answer?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Request body must be valid JSON." }, { status: 400 });
  }
  const question = typeof body.question === "string" ? body.question.trim().slice(0, 600) : "";
  // The answer is ignored on purpose: titles followed whatever point the answer led with.
  if (!question) return NextResponse.json({ error: "question is required." }, { status: 400 });

  try {
    const raw = await generateAtlasText({
      system: SYSTEM,
      messages: [{ role: "user", content: `Question: ${question}\n\nTitle:` }],
      temperature: 0.2,
      maxOutputTokens: 40,
      model: chatModel(),
      reasoningEffort: utilityReasoning(),
      signal: AbortSignal.timeout(8_000),
    });
    const title = cleanThreadTitle(raw);
    if (!title) return NextResponse.json({ error: "No title came back." }, { status: 502 });
    return NextResponse.json({ title });
  } catch {
    return NextResponse.json({ error: "Could not title the thread." }, { status: 502 });
  }
}
