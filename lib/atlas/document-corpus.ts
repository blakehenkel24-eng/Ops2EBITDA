import { createHash } from "node:crypto";
import type { DocxRevisionDocument } from "./docx-revisions";
import type {
  ClauseOutcome,
  CorpusClause,
  CorpusDocument,
  CorpusDocumentStatus,
  KnowledgeScope,
  NdaDirection,
  SourceAnchor,
} from "./document-knowledge";
import { isProductAuthor } from "@/lib/product";

export type CorpusEvidenceKind =
  | "tracked-deletion"
  | "tracked-insertion"
  | "word-comment"
  | "executed-current"
  | "unchanged-draft"
  | "plain-text";

export type WeightedCorpusClause = CorpusClause & {
  evidenceKind: CorpusEvidenceKind;
  evidenceWeight: number;
  revisionAuthor?: string;
  revisionDate?: string;
  revisionId?: string;
};

export type StructuredCorpusDocument = Omit<CorpusDocument, "clauses"> & {
  clauses: WeightedCorpusClause[];
};

export type CorpusSourceMetadata = {
  id: string;
  scope: KnowledgeScope;
  filename: string;
  status: CorpusDocumentStatus;
  direction?: NdaDirection;
  counterparty?: string;
  effectiveDate?: string;
  documentGroupId?: string;
  processingVersion: string;
  taxonomyByParagraph?: Readonly<Record<string, string>>;
};

function normalizeText(text: string): string {
  return text.normalize("NFKC").replace(/\s+/g, " ").trim().toLowerCase();
}

function hash(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

function anchor(part: string, paragraphId: string, text: string, context: string): SourceAnchor {
  return {
    part,
    paragraphId,
    normalizedTextHash: hash(normalizeText(text)),
    contextHash: hash(normalizeText(context)),
  };
}

function baseDocument(metadata: CorpusSourceMetadata): Omit<StructuredCorpusDocument, "clauses"> {
  return {
    id: metadata.id,
    scope: metadata.scope,
    filename: metadata.filename,
    status: metadata.status,
    direction: metadata.direction,
    counterparty: metadata.counterparty,
    effectiveDate: metadata.effectiveDate,
    documentGroupId: metadata.documentGroupId,
    processingVersion: metadata.processingVersion,
  };
}

function taxonomy(metadata: CorpusSourceMetadata, paragraphId: string): string {
  return metadata.taxonomyByParagraph?.[paragraphId] ?? "unclassified";
}

function clause(input: {
  metadata: CorpusSourceMetadata;
  id: string;
  paragraphId: string;
  text: string;
  context: string;
  outcome: ClauseOutcome;
  evidenceKind: CorpusEvidenceKind;
  evidenceWeight: number;
  pairedClauseId?: string;
  revisionAuthor?: string;
  revisionDate?: string;
  revisionId?: string;
  part?: string;
}): WeightedCorpusClause {
  return {
    id: input.id,
    taxonomy: taxonomy(input.metadata, input.paragraphId),
    text: input.text,
    normalizedText: normalizeText(input.text),
    anchor: anchor(input.part ?? "word/document.xml", input.paragraphId, input.text, input.context),
    outcome: input.outcome,
    pairedClauseId: input.pairedClauseId,
    evidenceKind: input.evidenceKind,
    evidenceWeight: input.evidenceWeight,
    revisionAuthor: input.revisionAuthor,
    revisionDate: input.revisionDate,
    revisionId: input.revisionId,
  };
}

export function mapDocxToCorpus(metadata: CorpusSourceMetadata, document: DocxRevisionDocument): StructuredCorpusDocument {
  const clauses: WeightedCorpusClause[] = [];

  for (const paragraph of document.paragraphs) {
    for (const [index, revision] of paragraph.revisions.entries()) {
      if (!revision.text) continue;
      const revisionKey = revision.id ?? `${index + 1}`;
      const id = `${metadata.id}:${paragraph.id}:revision:${revision.kind}:${revisionKey}`;
      const paired = paragraph.revisions.find((candidate) => candidate !== revision && candidate.kind !== revision.kind);
      const pairedId = paired ? `${metadata.id}:${paragraph.id}:revision:${paired.kind}:${paired.id ?? paragraph.revisions.indexOf(paired) + 1}` : undefined;
      const insertionAccepted = revision.kind === "insertion" && metadata.status === "executed";
      const unconfirmedAtlasProposal = isProductAuthor(revision.author) && metadata.status === "firm-redline";
      clauses.push(clause({
        metadata,
        id,
        paragraphId: paragraph.id,
        text: revision.text,
        context: `${paragraph.baselineText}\n${paragraph.currentText}`,
        outcome: unconfirmedAtlasProposal ? "proposed" : revision.kind === "deletion" ? "rejected" : insertionAccepted ? "accepted" : "proposed",
        evidenceKind: revision.kind === "deletion" ? "tracked-deletion" : "tracked-insertion",
        evidenceWeight: unconfirmedAtlasProposal ? 0.3 : revision.kind === "deletion" ? 1 : insertionAccepted ? 1 : 0.9,
        pairedClauseId: pairedId,
        revisionAuthor: revision.author,
        revisionDate: revision.date,
        revisionId: revision.id,
      }));
    }

    for (const comment of paragraph.comments) {
      if (!comment.text) continue;
      clauses.push(clause({
        metadata,
        id: `${metadata.id}:${paragraph.id}:comment:${comment.id}`,
        paragraphId: paragraph.id,
        text: comment.text,
        context: `${comment.baselineText}\n${comment.currentText}`,
        outcome: "guidance",
        evidenceKind: "word-comment",
        evidenceWeight: 0.8,
        revisionAuthor: comment.author,
        revisionDate: comment.date,
        revisionId: comment.id,
        part: "word/comments.xml",
      }));
    }

    const current = paragraph.currentText.trim();
    if (!current) continue;
    if (metadata.status === "executed") {
      clauses.push(clause({ metadata, id: `${metadata.id}:${paragraph.id}:current`, paragraphId: paragraph.id,
        text: current, context: paragraph.currentText, outcome: "final", evidenceKind: "executed-current", evidenceWeight: 0.95 }));
    } else if (!paragraph.revisions.length && metadata.status === "inbound-draft") {
      clauses.push(clause({ metadata, id: `${metadata.id}:${paragraph.id}:unchanged`, paragraphId: paragraph.id,
        text: current, context: paragraph.currentText, outcome: "proposed", evidenceKind: "unchanged-draft", evidenceWeight: 0.2 }));
    }
  }

  return { ...baseDocument(metadata), clauses };
}

export function mapPlainTextToCorpus(metadata: CorpusSourceMetadata, plainText: string): StructuredCorpusDocument {
  const passages = plainText.split(/(?:\r?\n){2,}/).map((text) => text.trim()).filter(Boolean);
  const outcome: ClauseOutcome = metadata.status === "executed" ? "final"
    : metadata.status === "playbook" ? "guidance"
      : "proposed";
  const evidenceWeight = metadata.status === "executed" ? 0.85 : metadata.status === "playbook" ? 0.8 : 0.2;
  const clauses = passages.map((text, index) => {
    const paragraphId = `text-${index + 1}`;
    return clause({ metadata, id: `${metadata.id}:${paragraphId}`, paragraphId, text, context: text, outcome,
      evidenceKind: "plain-text", evidenceWeight, part: "pdf:text" });
  });
  return { ...baseDocument(metadata), clauses };
}
