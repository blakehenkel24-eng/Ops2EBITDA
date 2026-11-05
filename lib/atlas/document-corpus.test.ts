import { describe, expect, it } from "vitest";
import type { DocxRevisionDocument } from "./docx-revisions";
import { mapDocxToCorpus, mapPlainTextToCorpus, type CorpusSourceMetadata } from "./document-corpus";

const metadata: CorpusSourceMetadata = {
  id: "nda-1", scope: { kind: "team", organizationId: "org-1" }, filename: "redline.docx",
  status: "firm-redline", direction: "mutual", processingVersion: "corpus-v1",
  taxonomyByParagraph: { "p-1": "residuals" },
};

const revisions: DocxRevisionDocument = {
  hasTrackedChanges: true,
  revisions: [], comments: [],
  paragraphs: [{
    id: "p-1", baselineText: "Residuals are permitted.", currentText: "Residuals are prohibited.",
    revisions: [
      { kind: "deletion", id: "1", author: "Counsel", text: "permitted", paragraphId: "p-1", baselineStart: 14, baselineEnd: 23, currentStart: 14, currentEnd: 14, commentIds: ["3"] },
      { kind: "insertion", id: "2", author: "Counsel", text: "prohibited", paragraphId: "p-1", baselineStart: 23, baselineEnd: 23, currentStart: 14, currentEnd: 24, commentIds: ["3"] },
    ],
    comments: [{ id: "3", author: "Partner", text: "Use house position.", paragraphId: "p-1", baselineStart: 14, baselineEnd: 23,
      currentStart: 14, currentEnd: 24, baselineText: "permitted", currentText: "prohibited" }],
  }, {
    id: "p-2", baselineText: "Two year term.", currentText: "Two year term.", revisions: [], comments: [],
  }],
};

describe("document corpus mapper", () => {
  it("maps tracked deletions, insertions, and comments to explicit outcomes", () => {
    const result = mapDocxToCorpus(metadata, revisions);
    expect(result.clauses).toEqual(expect.arrayContaining([
      expect.objectContaining({ text: "permitted", outcome: "rejected", evidenceKind: "tracked-deletion", evidenceWeight: 1, revisionAuthor: "Counsel" }),
      expect.objectContaining({ text: "prohibited", outcome: "proposed", evidenceKind: "tracked-insertion", evidenceWeight: 0.9 }),
      expect.objectContaining({ text: "Use house position.", outcome: "guidance", evidenceKind: "word-comment", evidenceWeight: 0.8 }),
    ]));
    expect(result.clauses.find((item) => item.text === "permitted")?.pairedClauseId).toContain("insertion:2");
    expect(result.clauses.every((item) => item.taxonomy === "residuals" || item.taxonomy === "unclassified")).toBe(true);
  });

  it("marks unchanged inbound text weak and never accepted", () => {
    const result = mapDocxToCorpus({ ...metadata, status: "inbound-draft" }, revisions);
    expect(result.clauses.find((item) => item.text === "Two year term.")).toMatchObject({
      outcome: "proposed", evidenceKind: "unchanged-draft", evidenceWeight: 0.2,
    });
    expect(result.clauses.some((item) => item.outcome === "accepted")).toBe(false);
  });

  it("treats insertions in executed documents as accepted and current text as final", () => {
    const result = mapDocxToCorpus({ ...metadata, status: "executed" }, revisions);
    expect(result.clauses.find((item) => item.evidenceKind === "tracked-insertion")?.outcome).toBe("accepted");
    expect(result.clauses.filter((item) => item.evidenceKind === "executed-current").map((item) => item.outcome)).toEqual(["final", "final"]);
  });

  it("preserves exact quotes and stable source anchors", () => {
    const first = mapDocxToCorpus(metadata, revisions);
    const second = mapDocxToCorpus(metadata, revisions);
    expect(first.clauses[0].text).toBe("permitted");
    expect(first.clauses[0].anchor).toEqual(second.clauses[0].anchor);
    expect(first.clauses[0].anchor.part).toBe("word/document.xml");
    expect(first.clauses[2].anchor.part).toBe("word/comments.xml");
  });

  it("maps plain PDF passages without treating draft text as accepted precedent", () => {
    const draft = mapPlainTextToCorpus({ ...metadata, filename: "draft.pdf", status: "inbound-draft" }, "First clause.\n\nSecond clause.");
    expect(draft.clauses).toHaveLength(2);
    expect(draft.clauses.every((item) => item.outcome === "proposed" && item.evidenceWeight === 0.2)).toBe(true);
    expect(draft.clauses[0]).toMatchObject({ text: "First clause.", anchor: { part: "pdf:text", paragraphId: "text-1" } });
    const executed = mapPlainTextToCorpus({ ...metadata, filename: "final.pdf", status: "executed" }, "Final clause.");
    expect(executed.clauses[0]).toMatchObject({ outcome: "final", evidenceWeight: 0.85 });
  });

  it("does not treat Atlas-generated redlines as confirmed team decisions", () => {
    const atlas = structuredClone(revisions);
    atlas.paragraphs[0].revisions.forEach((revision) => { revision.author = "Atlas IQ"; });
    const result = mapDocxToCorpus(metadata, atlas);
    expect(result.clauses.filter((item) => item.revisionAuthor === "Atlas IQ")).toEqual(expect.arrayContaining([
      expect.objectContaining({ evidenceKind: "tracked-deletion", outcome: "proposed", evidenceWeight: 0.3 }),
      expect.objectContaining({ evidenceKind: "tracked-insertion", outcome: "proposed", evidenceWeight: 0.3 }),
    ]));
  });
});
