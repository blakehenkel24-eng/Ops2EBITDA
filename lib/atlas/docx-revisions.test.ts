import { describe, expect, it } from "vitest";
import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import { Document, Packer, Paragraph, TextRun } from "docx";
import JSZip from "jszip";
import { extractDocxRevisionEvidence } from "./docx-revisions";

async function docx(text = "Residuals may be retained in memory.") {
  const document = new Document({ sections: [{ children: [new Paragraph({ children: [new TextRun(text)] })] }] });
  return new Uint8Array(await Packer.toBuffer(document));
}

async function withParts(documentXml: string, commentsXml?: string) {
  const zip = await JSZip.loadAsync(await docx());
  zip.file("word/document.xml", `<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${documentXml}</w:body></w:document>`);
  if (commentsXml) zip.file("word/comments.xml", commentsXml);
  return zip.generateAsync({ type: "uint8array" });
}

describe("DOCX tracked-change ingestion", () => {
  it("extracts split-run insertions and deletions with baseline/current text and revision metadata", async () => {
    const bytes = await withParts('<w:p><w:r><w:t>We </w:t></w:r><w:del w:id="8" w:author="Counsel" w:date="2026-07-01T10:00:00Z"><w:r><w:delText>allow old</w:delText></w:r></w:del><w:ins w:id="9" w:author="Team"><w:r><w:t>reject </w:t></w:r><w:r><w:t>new</w:t></w:r></w:ins><w:r><w:t> terms.</w:t></w:r></w:p>');
    const result = await extractDocxRevisionEvidence(bytes);
    expect(result.paragraphs[0]).toMatchObject({ baselineText: "We allow old terms.", currentText: "We reject new terms." });
    expect(result.revisions).toEqual([
      expect.objectContaining({ kind: "deletion", id: "8", author: "Counsel", text: "allow old", baselineStart: 3, baselineEnd: 12, currentStart: 3, currentEnd: 3 }),
      expect.objectContaining({ kind: "insertion", id: "9", author: "Team", text: "reject new", baselineStart: 12, baselineEnd: 12, currentStart: 3, currentEnd: 13 }),
    ]);
  });

  it("anchors Word comments to exact baseline/current ranges and associates revisions", async () => {
    const bytes = await withParts('<w:p><w:r><w:t>Before </w:t></w:r><w:commentRangeStart w:id="4"/><w:del w:id="1"><w:r><w:delText>old</w:delText></w:r></w:del><w:ins w:id="2"><w:r><w:t>new</w:t></w:r></w:ins><w:commentRangeEnd w:id="4"/><w:r><w:commentReference w:id="4"/></w:r><w:r><w:t> after</w:t></w:r></w:p>',
      '<?xml version="1.0"?><w:comments xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:comment w:id="4" w:author="Partner" w:date="2026-07-02T00:00:00Z"><w:p><w:r><w:t>Use house fallback.</w:t></w:r></w:p></w:comment></w:comments>');
    const result = await extractDocxRevisionEvidence(bytes);
    expect(result.comments[0]).toMatchObject({ id: "4", author: "Partner", text: "Use house fallback.", baselineText: "old", currentText: "new" });
    expect(result.revisions.every((revision) => revision.commentIds.includes("4"))).toBe(true);
  });

  it("returns unchanged documents without invented revision evidence", async () => {
    const result = await extractDocxRevisionEvidence(await docx());
    expect(result.hasTrackedChanges).toBe(false);
    expect(result.revisions).toEqual([]);
    expect(result.paragraphs[0].baselineText).toBe(result.paragraphs[0].currentText);
  });

  it("fails closed on malformed revision ranges and unsafe XML", async () => {
    await expect(extractDocxRevisionEvidence(await withParts('<w:p><w:ins w:id="1"><w:r><w:t>open</w:t></w:r></w:p>'))).rejects.toThrow("malformed");
    await expect(extractDocxRevisionEvidence(await withParts('<!DOCTYPE x [<!ENTITY y "boom">]><w:p><w:r><w:t>&y;</w:t></w:r></w:p>'))).rejects.toThrow("unsupported XML");
  });

  it("reads every existing real DOCX fixture without inventing evidence", async () => {
    const directory = join(process.cwd(), "Test NDAs");
    const files = (await readdir(directory)).filter((name) => name.endsWith(".docx"));
    expect(files.length).toBeGreaterThanOrEqual(8);
    for (const filename of files) {
      const result = await extractDocxRevisionEvidence(new Uint8Array(await readFile(join(directory, filename))));
      expect(result.paragraphs.length, filename).toBeGreaterThan(0);
      expect(result.revisions.every((revision) => revision.text.length > 0), filename).toBe(true);
    }
  });
});
