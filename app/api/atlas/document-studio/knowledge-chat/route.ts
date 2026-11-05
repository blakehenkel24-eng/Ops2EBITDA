import { NextResponse } from "next/server";
import { generateAtlasText } from "@/lib/atlas/llm";
import { retrieveDocumentPassages } from "@/lib/atlas/document-retrieval";

export const maxDuration = 60;

type Source = { id: string; filename: string; text: string };

export async function POST(request: Request) {
  if (process.env.NODE_ENV === "production") return NextResponse.json({ error: "Document knowledge chat is not enabled" }, { status: 404 });
  try {
    const body = await request.json() as { question?: unknown; sources?: unknown; framework?: unknown };
    const question = typeof body.question === "string" ? body.question.trim().slice(0, 2_000) : "";
    const sources = Array.isArray(body.sources) ? body.sources.filter((source): source is Source => Boolean(source && typeof source.id === "string" && typeof source.filename === "string" && typeof source.text === "string")).slice(0, 100) : [];
    if (!question || !sources.length) return NextResponse.json({ error: "Question and knowledge sources are required" }, { status: 400 });
    const known = new Map(sources.map((source) => [source.id, source]));
    const passages = retrieveDocumentPassages(question, sources);
    const context = passages.map((passage) => `SOURCE ${passage.sourceId} | ${passage.filename}\n${passage.text}`).join("\n\n");
    const output = await generateAtlasText({
      system: "Answer PE team precedent questions only from supplied sources and active framework. Return JSON only: {answer:string,citations:[{sourceId:string,quote:string}]}. Every factual precedent claim needs citation. quote must be exact text from source. If evidence is absent, say so. Distinguish recurring precedent from exception and explicit framework policy.",
      messages: [{ role: "user", content: `ACTIVE FRAMEWORK:\n${JSON.stringify(body.framework)}\n\nQUESTION:\n${question}\n\nSOURCES:\n${context}` }],
      temperature: 0.1,
      maxOutputTokens: 2_500,
      model: process.env.OPENROUTER_KNOWLEDGE_MODEL,
      signal: request.signal,
    });
    const parsed = JSON.parse(output.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "")) as { answer?: unknown; citations?: unknown };
    if (typeof parsed.answer !== "string" || !Array.isArray(parsed.citations)) throw new Error("Atlas returned an invalid precedent answer");
    if (!parsed.citations.length && !/no (?:supporting )?(?:evidence|precedent)|evidence is (?:absent|not available)|not found/i.test(parsed.answer)) {
      throw new Error("Atlas returned an uncited precedent answer");
    }
    const citations = parsed.citations.map((citation) => {
      if (!citation || typeof citation !== "object") throw new Error("Atlas returned an invalid citation");
      const value = citation as { sourceId?: unknown; quote?: unknown };
      const source = typeof value.sourceId === "string" ? known.get(value.sourceId) : undefined;
      if (!source || typeof value.quote !== "string" || !source.text.includes(value.quote)) throw new Error("Atlas returned an unsupported citation");
      return { sourceId: source.id, filename: source.filename, quote: value.quote };
    });
    return NextResponse.json({ answer: parsed.answer, citations });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Precedent search failed" }, { status: 400 });
  }
}
