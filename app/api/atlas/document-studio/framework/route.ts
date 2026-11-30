import { NextResponse } from "next/server";
import { DocxInspectionError } from "@/lib/atlas/docx-inspection";
import { generateAtlasText } from "@/lib/atlas/llm";
import { isDocxFilename, MAX_DOCX_BYTES } from "@/lib/atlas/document-studio";
import { extractPdfText } from "@/lib/atlas/digest";
import { MAX_PDF_BYTES } from "@/lib/atlas/deal-upload";
import { extractDocxRevisionEvidence } from "@/lib/atlas/docx-revisions";
import { pairDocumentVersions, type DocumentVersionStatus } from "@/lib/atlas/document-pairing";
import { mapDocxToCorpus, mapPlainTextToCorpus } from "@/lib/atlas/document-corpus";
import type { CorpusDocumentStatus } from "@/lib/atlas/document-knowledge";
import { PRODUCT_NAME } from "@/lib/product";

export const runtime = "nodejs";
export const maxDuration = 120;

const MAX_FILES = 100;
const MAX_CORPUS_CHARS = 1_000_000;
const MAX_BATCH_CHARS = 125_000;
const STATUSES = new Set(["inbound-draft", "firm-redline", "executed", "template", "playbook"]);
const BASE_TEMPLATE_TEXT = "Playbook starting point only; user approval required. Residuals: remove broad unaided-memory rights. Confidentiality term: use a defined reciprocal period and preserve trade-secret protection where applicable. Non-solicitation: narrow scope, covered people, and duration. Governing law and venue: flag deviations from the user's approved forum. Compelled disclosure: permit legally required disclosure with notice where allowed. Return or destruction: allow routine archival and backup exceptions subject to continuing confidentiality.";

type ProposedRule = {
  clause: string;
  position: string;
  replacement: string;
  comment: string;
  confidence: number;
  sourceIds: string[];
  evidence: Array<{ sourceId: string; quote: string; kind: "deletion" | "insertion" | "comment" | "final-language" | "playbook" }>;
};

const FRAMEWORK_SYSTEM = `You build a concise PE-team NDA house framework from supplied historical documents. Native tracked changes authored by team/counsel are strongest evidence: deletions show language removed; insertions show replacement added; Word comments explain reason. Revisions authored by ${PRODUCT_NAME} (or its earlier name, Atlas IQ) are unconfirmed proposals unless present in an executed/final document; never treat them as team precedent. Executed/final language is next strongest. Unchanged draft language is weak evidence and must not be treated as approved policy without final/redline support. Playbooks override historical inference. Never invent precedent. Return JSON only. Every rule needs exact-quote evidence from supplied SOURCE text. Word comments must explain business reason without naming confidential documents. Schema: {name:string,summary:string,rules:[{clause:string,position:string,replacement:string,comment:string,confidence:number,evidence:[{sourceId:string,quote:string,kind:'deletion'|'insertion'|'comment'|'final-language'|'playbook'}]}]}`;

function corpusBatches(sources: Array<{ id: string; filename: string; status: string; text: string; hasRevisions: boolean }>) {
  const batches: typeof sources[] = [];
  let current: typeof sources = [];
  let chars = 0;
  for (const source of sources) {
    if (current.length && chars + source.text.length > MAX_BATCH_CHARS) { batches.push(current); current = []; chars = 0; }
    current.push(source); chars += source.text.length;
  }
  if (current.length) batches.push(current);
  return batches;
}

function pairingStatus(status: string): DocumentVersionStatus {
  if (status === "firm-redline") return "redline";
  if (status === "inbound-draft") return "inbound";
  if (status === "executed") return "executed";
  if (status === "playbook") return "playbook";
  if (status === "template") return "template";
  return "unknown";
}

function parseProposal(text: string, sources: Array<{ id: string; text: string }>): { name: string; summary: string; rules: ProposedRule[] } {
  const cleaned = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  const value = JSON.parse(cleaned) as { name?: unknown; summary?: unknown; rules?: unknown };
  if (typeof value.name !== "string" || typeof value.summary !== "string" || !Array.isArray(value.rules)) {
    throw new Error("Atlas returned an invalid framework proposal");
  }
  const rules = value.rules.map((rule) => {
    if (!rule || typeof rule !== "object") throw new Error("Atlas returned an invalid framework rule");
    const candidate = rule as Record<string, unknown>;
    const evidence = Array.isArray(candidate.evidence) ? candidate.evidence.map((raw) => {
      if (!raw || typeof raw !== "object") throw new Error("Atlas returned invalid framework evidence");
      const item = raw as Record<string, unknown>;
      if (typeof item.sourceId !== "string" || typeof item.quote !== "string" || !["deletion", "insertion", "comment", "final-language", "playbook"].includes(String(item.kind))) throw new Error("Atlas returned invalid framework evidence");
      const source = sources.find((entry) => entry.id === item.sourceId);
      if (!source || !source.text.includes(item.quote)) throw new Error("Atlas returned unsupported framework evidence");
      return item as ProposedRule["evidence"][number];
    }) : [];
    const sourceIds = [...new Set(evidence.map((item) => item.sourceId))];
    if (
      typeof candidate.clause !== "string" || typeof candidate.position !== "string" ||
      typeof candidate.replacement !== "string" || typeof candidate.comment !== "string" ||
      typeof candidate.confidence !== "number" || candidate.confidence < 0 || candidate.confidence > 1 ||
      sourceIds.length === 0
    ) throw new Error("Atlas returned an unsupported framework rule");
    return { clause: candidate.clause, position: candidate.position, replacement: candidate.replacement, comment: candidate.comment, confidence: candidate.confidence, sourceIds, evidence };
  });
  if (!rules.length) throw new Error("Atlas returned an empty framework proposal");
  return { name: value.name, summary: value.summary, rules };
}

async function generateFrameworkProposal(input: {
  system: string;
  prompt: string;
  sources: Array<{ id: string; text: string }>;
  signal: AbortSignal;
  maxOutputTokens?: number;
}) {
  let firstFailure: unknown;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const retryInstruction = attempt === 0 ? "" : "\n\nYour previous response was incomplete or invalid JSON. Start over. Return one complete compact JSON object, no markdown, no reasoning, and at most 20 highest-confidence rules.";
    try {
      const response = await generateAtlasText({
        system: input.system,
        messages: [{ role: "user", content: input.prompt + retryInstruction }],
        temperature: attempt === 0 ? 0.1 : 0,
        maxOutputTokens: attempt === 0 ? (input.maxOutputTokens ?? 8_000) : 12_000,
        model: process.env.OPENROUTER_FRAMEWORK_MODEL || "openai/gpt-4.1-mini",
        signal: AbortSignal.any([input.signal, AbortSignal.timeout(attempt === 0 ? 50_000 : 60_000)]),
        jsonMode: true,
      });
      if (!response.trim()) throw new SyntaxError("Empty model response");
      return parseProposal(response, input.sources);
    } catch (error) {
      firstFailure ??= error;
      const retryable = error instanceof SyntaxError || error instanceof DOMException && error.name === "TimeoutError" || /invalid framework proposal|invalid framework rule|empty framework proposal/i.test(error instanceof Error ? error.message : "");
      if (!retryable) throw error;
    }
  }
  throw new Error("Atlas could not complete the framework analysis. Please retry; your uploaded files are still selected.", { cause: firstFailure });
}

export async function POST(request: Request) {
  if (process.env.NODE_ENV === "production") return NextResponse.json({ error: "Document Studio setup is not enabled" }, { status: 404 });
  try {
    const form = await request.formData();
    const files = form.getAll("files").filter((entry): entry is File => entry instanceof File);
    const rawMetadata = String(form.get("metadata") || "[]");
    const metadata = JSON.parse(rawMetadata) as Array<{ filename?: unknown; status?: unknown }>;
    const useBaseTemplate = form.get("baseTemplate") === "true";
    const guidance = String(form.get("guidance") || "").trim().slice(0, 8_000);
    if ((!files.length && !useBaseTemplate) || files.length > MAX_FILES) {
      return NextResponse.json({ error: `Upload up to ${MAX_FILES} documents or use the recommended base template` }, { status: 400 });
    }

    const sources: { id: string; filename: string; status: string; text: string; hasRevisions: boolean }[] = [];
    let corpusChars = 0;
    if (useBaseTemplate) {
      sources.push({ id: "BASE-TEMPLATE", filename: "Atlas recommended NDA starting framework", status: "playbook", text: BASE_TEMPLATE_TEXT, hasRevisions: false });
      corpusChars = BASE_TEMPLATE_TEXT.length;
    }
    for (const [index, file] of files.entries()) {
      const pdf = file.name.toLowerCase().endsWith(".pdf");
      if ((!pdf && !isDocxFilename(file.name)) || file.size === 0 || file.size > (pdf ? MAX_PDF_BYTES : MAX_DOCX_BYTES)) {
        return NextResponse.json({ error: `${file.name} must be a valid .docx or PDF within the size limit` }, { status: 400 });
      }
      const bytes = new Uint8Array(await file.arrayBuffer());
      if (pdf && new TextDecoder().decode(bytes.subarray(0, 5)) !== "%PDF-") {
        return NextResponse.json({ error: `${file.name} is not a valid PDF` }, { status: 400 });
      }
      let extracted: string;
      let hasRevisions = false;
      const requestedStatus = metadata[index]?.status;
      const status = typeof requestedStatus === "string" && STATUSES.has(requestedStatus) ? requestedStatus as CorpusDocumentStatus : "inbound-draft";
      const corpusMetadata = { id: `DOC-${index + 1}`, scope: { kind: "team" as const, organizationId: "preview" }, filename: file.name.slice(0, 180), status, processingVersion: "document-studio-v1" };
      if (pdf) {
        const plainText = await extractPdfText(bytes);
        const structured = mapPlainTextToCorpus(corpusMetadata, plainText);
        extracted = structured.clauses.map((clause) => `EVIDENCE kind=${clause.evidenceKind} outcome=${clause.outcome} weight=${clause.evidenceWeight} source=${clause.id}\nQUOTE: ${clause.text}`).join("\n\n");
      }
      else {
        const revisionDocument = await extractDocxRevisionEvidence(bytes);
        hasRevisions = revisionDocument.hasTrackedChanges;
        const structured = mapDocxToCorpus(corpusMetadata, revisionDocument);
        extracted = structured.clauses.map((clause) => `EVIDENCE kind=${clause.evidenceKind} outcome=${clause.outcome} weight=${clause.evidenceWeight} source=${clause.id}${clause.revisionAuthor ? ` author=${clause.revisionAuthor}` : ""}${clause.revisionDate ? ` date=${clause.revisionDate}` : ""}\nQUOTE: ${clause.text}`).join("\n\n");
      }
      const text = extracted;
      if (!text) continue;
      if (corpusChars + text.length > MAX_CORPUS_CHARS) return NextResponse.json({ error: "Corpus exceeds the 1,000,000-character preview limit. Split it into smaller collections." }, { status: 413 });
      sources.push({ id: `DOC-${index + 1}`, filename: file.name.slice(0, 180), status, text, hasRevisions });
      corpusChars += text.length;
    }
    if (!sources.length) return NextResponse.json({ error: "No readable NDA text found" }, { status: 400 });

    const sourceIds = new Set(sources.map((source) => source.id));
    const versionGroups = pairDocumentVersions(sources.map((source) => ({ id: source.id, filename: source.filename, status: pairingStatus(source.status), text: source.text, hasRevisions: source.hasRevisions })));
    const confirmedGroups = versionGroups.filter((group) => !group.requiresConfirmation);
    const groupContext = confirmedGroups.length ? `\n\nCONFIDENT VERSION GROUPS:\n${confirmedGroups.map((group) => group.documentIds.join(" -> ")).join("\n")}` : "";
    const batches = corpusBatches(sources);
    const batchProposals = await Promise.all(batches.map(async (batch) => {
      const corpus = batch.map((source) => `SOURCE ${source.id} | status=${source.status} | nativeRevisions=${source.hasRevisions} | ${source.filename}\n${source.text}`).join("\n\n") + groupContext;
      return generateFrameworkProposal({
        system: FRAMEWORK_SYSTEM,
        prompt: `${guidance ? `User guidance:\n${guidance}\n\n` : ""}Analyze this complete corpus batch. Preserve source citations for final synthesis. Return at most 20 highest-confidence rules:\n\n${corpus}`,
        sources,
        signal: request.signal,
      });
    }));
    let proposal = batchProposals[0];
    if (batchProposals.length > 1) {
      proposal = await generateFrameworkProposal({
        system: FRAMEWORK_SYSTEM,
        prompt: `${guidance ? `User guidance:\n${guidance}\n\n` : ""}Merge these source-grounded batch frameworks. Prefer explicit playbook rules, then repeated tracked edits, then executed language. Retain exact evidence quotes and source IDs. Resolve contradictions by lowering confidence or separating conditional positions. Return at most 20 highest-confidence rules:\n${JSON.stringify(batchProposals)}`,
        sources,
        signal: request.signal,
      });
    }
    if (proposal.rules.some((rule) => rule.sourceIds.some((id) => !sourceIds.has(id)))) {
      return NextResponse.json({ error: "Atlas framework cited an unknown source" }, { status: 502 });
    }

    return NextResponse.json({
      framework: {
        id: crypto.randomUUID(),
        version: 1,
        status: "proposed",
        createdAt: new Date().toISOString(),
        documentCount: sources.length,
        knowledge: sources,
        proposedVersionGroups: versionGroups,
        ...proposal,
      },
    });
  } catch (error) {
    const status = error instanceof DocxInspectionError ? error.status : 500;
    return NextResponse.json({ error: error instanceof Error ? error.message : "Framework analysis failed" }, { status });
  }
}
