import { NextResponse } from "next/server";
import { generateAtlasText } from "@/lib/atlas/llm";
import { extractDocxParagraphs } from "@/lib/atlas/docx-inspection";
import { createSourceAnchor, renderDocumentRedline } from "@/lib/atlas/document-redline";
import type { RevisionOperation } from "@/lib/atlas/document-redline-contracts";
import { isDocxFilename, MAX_DOCX_BYTES } from "@/lib/atlas/document-studio";
import { PRODUCT_NAME } from "@/lib/product";

export const runtime = "nodejs";
export const maxDuration = 120;

type Framework = {
  id: string; version: number; name: string;
  rules: Array<{ clause: string; position: string; replacement: string; comment: string; confidence: number; reviewDecision?: "approved" | "comment-only" }>;
};

type ModelEdit = { sourceId: string; sourceText: string; start: number; end: number; replacement: string; ruleIndex: number; reason: string };

function safeName(name: string) {
  const base = name.split(/[\\/]/).pop()?.replace(/[^a-zA-Z0-9._ -]/g, "") || "nda.docx";
  return base.replace(/\.docx$/i, "-Atlas-redline.docx");
}

function parseEdits(text: string): ModelEdit[] {
  const cleaned = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  const body = JSON.parse(cleaned) as { edits?: unknown };
  if (!Array.isArray(body.edits)) throw new Error("Atlas returned an invalid redline plan");
  return body.edits.map((entry) => {
    if (!entry || typeof entry !== "object") throw new Error("Atlas returned an invalid edit");
    const edit = entry as Record<string, unknown>;
    if (typeof edit.sourceId !== "string" || typeof edit.sourceText !== "string" || typeof edit.start !== "number" || typeof edit.end !== "number" || typeof edit.replacement !== "string" || typeof edit.ruleIndex !== "number" || typeof edit.reason !== "string") {
      throw new Error("Atlas returned an invalid edit");
    }
    return edit as ModelEdit;
  });
}

export async function POST(request: Request) {
  if (process.env.NODE_ENV === "production") return NextResponse.json({ error: "Document Studio redlining is not enabled" }, { status: 404 });
  try {
    const form = await request.formData();
    const file = form.get("file");
    const rawFramework = form.get("framework");
    if (!(file instanceof File) || typeof rawFramework !== "string") return NextResponse.json({ error: "file and framework are required" }, { status: 400 });
    if (!isDocxFilename(file.name) || file.size === 0 || file.size > MAX_DOCX_BYTES) return NextResponse.json({ error: "Choose a valid Word .docx smaller than 15 MB" }, { status: 400 });
    const framework = JSON.parse(rawFramework) as Framework;
    if (!framework.id || !Number.isInteger(framework.version) || !Array.isArray(framework.rules) || !framework.rules.length) return NextResponse.json({ error: "Active framework is invalid" }, { status: 400 });
    const activeRules = framework.rules.filter((rule) => rule.reviewDecision === "approved" || rule.reviewDecision === "comment-only" || rule.reviewDecision === undefined);
    if (!activeRules.length) return NextResponse.json({ error: "Active framework has no approved review rules" }, { status: 422 });

    const bytes = new Uint8Array(await file.arrayBuffer());
    const paragraphs = extractDocxParagraphs(bytes);
    const chunks: string[] = [];
    let chunk = "";
    for (const paragraph of paragraphs) {
      const line = `${paragraph.id}: ${paragraph.text}\n`;
      if (chunk && chunk.length + line.length > 70_000) { chunks.push(chunk); chunk = ""; }
      chunk += line;
    }
    if (chunk) chunks.push(chunk);
    const edits = (await Promise.all(chunks.map(async (documentText) => parseEdits(await generateAtlasText({
      system: "Apply supplied NDA house framework to supplied paragraphs. Return JSON only: {edits:[{sourceId:string,sourceText:string,start:number,end:number,replacement:string,ruleIndex:number,reason:string}]}. sourceText must exactly equal the full supplied paragraph. start/end are UTF-16 offsets selecting text. Use only supplied rule indexes. For comment-only rules, select the precise concerning text and set replacement equal to that selected text. Make no finding when support is uncertain. Never invent text or source IDs. Prefer the smallest precise finding. No overlapping findings or multiple findings in one paragraph.",
      messages: [{ role: "user", content: `FRAMEWORK ${framework.name} v${framework.version}:\n${JSON.stringify(activeRules)}\n\nDOCUMENT:\n${documentText}` }],
      temperature: 0,
      maxOutputTokens: 6_000,
      model: process.env.OPENROUTER_REDLINE_MODEL,
      signal: request.signal,
    }))))).flat();
    if (!edits.length) return NextResponse.json({ error: "No framework-backed redlines were proposed" }, { status: 422 });

    const seen = new Set<string>();
    const now = new Date().toISOString();
    const operations: RevisionOperation[] = edits.map((edit, index) => {
      const paragraphIndex = Number(edit.sourceId.match(/^p-(\d+)$/)?.[1]) - 1;
      const paragraph = paragraphs[paragraphIndex];
      const rule = activeRules[edit.ruleIndex];
      if (!paragraph || paragraph.id !== edit.sourceId || paragraph.text !== edit.sourceText || !rule || seen.has(edit.sourceId) || edit.start < 0 || edit.end <= edit.start || edit.end > edit.sourceText.length) {
        throw new Error("Atlas proposed an ungrounded or overlapping redline");
      }
      seen.add(edit.sourceId);
      return {
        id: `edit-${index + 1}`,
        anchor: createSourceAnchor({ part: "word/document.xml", paragraphIndex, expectedText: edit.sourceText }),
        start: edit.start,
        end: edit.end,
        replacementText: edit.replacement,
        commentOnly: rule.reviewDecision === "comment-only",
        author: PRODUCT_NAME,
        timestamp: now,
        frameworkVersionId: `${framework.id}:v${framework.version}`,
        frameworkRuleId: `${framework.id}:rule-${edit.ruleIndex + 1}`,
        comment: { author: PRODUCT_NAME, initials: "AI", text: `${rule.comment || edit.reason} Framework: ${rule.clause}.` },
      };
    });
    const rendered = await renderDocumentRedline(bytes, operations);
    return new Response(rendered.bytes as BodyInit, {
      status: 200,
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        "Content-Disposition": `attachment; filename="${safeName(file.name)}"`,
        "X-Atlas-Revisions": String(rendered.validation.revisionsWritten),
        "X-Atlas-Comments": String(rendered.validation.commentsWritten),
      },
    });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Redline generation failed" }, { status: 400 });
  }
}
