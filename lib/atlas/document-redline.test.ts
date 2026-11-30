import { describe, expect, it } from "vitest";
import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import { Document, Packer, Paragraph, TextRun } from "docx";
import JSZip from "jszip";
import type { RevisionOperation } from "./document-redline-contracts";
import { createSourceAnchor, DocumentRedlineError, renderDocumentRedline } from "./document-redline";
import { PRODUCT_NAME } from "@/lib/product";

async function fixture(lines: (string | string[])[]) {
  const doc = new Document({ sections: [{ children: lines.map((line) => new Paragraph({
    children: (Array.isArray(line) ? line : [line]).map((text) => new TextRun(text)),
  })) }] });
  return new Uint8Array(await Packer.toBuffer(doc));
}

function operation(expectedText: string, overrides: Partial<RevisionOperation> = {}): RevisionOperation {
  return {
    id: "op-1",
    anchor: createSourceAnchor({ part: "word/document.xml", paragraphIndex: 0, expectedText }),
    start: expectedText.indexOf("Residuals"),
    end: expectedText.length,
    replacementText: "Residuals may not be used.",
    author: PRODUCT_NAME,
    timestamp: "2026-07-10T12:00:00Z",
    frameworkVersionId: "framework-v1",
    frameworkRuleId: "NDA-RES-001",
    comment: { author: PRODUCT_NAME, initials: "AI", text: "Removed under house residuals rule; supported by approved precedent." },
    ...overrides,
  };
}

describe("document redline renderer", () => {
  it("writes native tracked deletion, insertion, attached comment, and package declarations", async () => {
    const source = await fixture([["Residuals may be retained ", "in unaided memory."]]);
    const result = await renderDocumentRedline(source, [operation("Residuals may be retained in unaided memory.")]);
    const zip = await JSZip.loadAsync(result.bytes, { checkCRC32: true });
    const documentXml = await zip.file("word/document.xml")!.async("string");
    const commentsXml = await zip.file("word/comments.xml")!.async("string");
    const rels = await zip.file("word/_rels/document.xml.rels")!.async("string");
    const types = await zip.file("[Content_Types].xml")!.async("string");
    const settings = await zip.file("word/settings.xml")!.async("string");

    expect(documentXml).toContain('<w:del w:id="');
    expect(documentXml).toContain("<w:delText");
    expect(documentXml).toContain("Residuals may be retained in unaided memory.");
    expect(documentXml).toContain("<w:ins w:id=");
    expect(documentXml).toContain("Residuals may not be used.");
    expect(documentXml).toContain('<w:commentRangeStart w:id="0"/>');
    expect(documentXml).toContain('<w:commentReference w:id="0"/>');
    expect(commentsXml).toContain("Removed under house residuals rule");
    expect(rels).toContain("relationships/comments");
    expect(types).toContain("wordprocessingml.comments+xml");
    expect(settings).toContain("<w:trackRevisions/>");
    expect(result.validation).toMatchObject({ packageValid: true, anchorsValidated: 1, revisionsWritten: 2, commentsWritten: 1 });
  });

  it("preserves every unrelated ZIP entry byte-for-byte", async () => {
    const source = await fixture(["Residuals are permitted.", "Unchanged paragraph."]);
    const before = await JSZip.loadAsync(source);
    const result = await renderDocumentRedline(source, [operation("Residuals are permitted.")]);
    const after = await JSZip.loadAsync(result.bytes);
    const changed = new Set(result.validation.changedParts);
    for (const name of Object.keys(before.files)) {
      if (before.files[name].dir || changed.has(name)) continue;
      expect(await after.file(name)!.async("uint8array"), name).toEqual(await before.file(name)!.async("uint8array"));
    }
  });

  it("fails closed when source text or hash does not match", async () => {
    const source = await fixture(["Residuals are permitted."]);
    await expect(renderDocumentRedline(source, [operation("Residuals are forbidden.")])).rejects.toThrow("source anchor does not match");
    const badHash = operation("Residuals are permitted.");
    badHash.anchor.normalizedTextHash = "0".repeat(64);
    await expect(renderDocumentRedline(source, [badHash])).rejects.toThrow(DocumentRedlineError);
  });

  it("rejects overlapping edits and unsupported existing revision targets", async () => {
    const source = await fixture(["Residuals are permitted."]);
    await expect(renderDocumentRedline(source, [operation("Residuals are permitted."), operation("Residuals are permitted.", { id: "op-2" })]))
      .rejects.toThrow("Multiple operations on one paragraph");

    const zip = await JSZip.loadAsync(source);
    const xml = await zip.file("word/document.xml")!.async("string");
    zip.file("word/document.xml", xml.replace("<w:r>", '<w:ins w:id="9" w:author="Other"><w:r>').replace("</w:r>", "</w:r></w:ins>"));
    const revised = await zip.generateAsync({ type: "uint8array" });
    await expect(renderDocumentRedline(revised, [operation("Residuals are permitted.")])).rejects.toThrow("existing revision");
  });

  it("preserves existing comments and allocates a new comment ID", async () => {
    const source = await fixture(["Residuals are permitted."]);
    const zip = await JSZip.loadAsync(source);
    zip.file("word/comments.xml", '<?xml version="1.0"?><w:comments xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:comment w:id="4" w:author="Prior"><w:p><w:r><w:t>Prior note</w:t></w:r></w:p></w:comment></w:comments>');
    const withComment = await zip.generateAsync({ type: "uint8array" });
    const result = await renderDocumentRedline(withComment, [operation("Residuals are permitted.")]);
    const output = await JSZip.loadAsync(result.bytes);
    const comments = await output.file("word/comments.xml")!.async("string");
    const document = await output.file("word/document.xml")!.async("string");
    expect(comments).toContain("Prior note");
    expect(comments).toContain('<w:comment w:id="5"');
    expect(document).toContain('<w:commentRangeStart w:id="5"/>');
  });

  it("attaches comment-only guidance without creating tracked revisions", async () => {
    const text = "Residuals may be retained.";
    const source = await fixture([text]);
    const result = await renderDocumentRedline(source, [operation(text, {
      start: 0,
      end: 9,
      replacementText: "Residuals",
      commentOnly: true,
    })]);
    const output = await JSZip.loadAsync(result.bytes);
    const document = await output.file("word/document.xml")!.async("string");
    expect(document).toContain("<w:commentRangeStart");
    expect(document).not.toContain("<w:del ");
    expect(document).not.toContain("<w:ins ");
    expect(result.validation.revisionsWritten).toBe(0);
    expect(result.validation.commentsWritten).toBe(1);
  });

  it("supports grounded edits across separate paragraphs with UTF-16 text", async () => {
    const first = "Party 🤝 may retain residuals.";
    const second = "The term is five years.";
    const source = await fixture([first, second]);
    const result = await renderDocumentRedline(source, [
      operation(first, { id: "unicode", start: first.indexOf("residuals"), end: first.indexOf("residuals") + 9, replacementText: "no residuals" }),
      operation(second, { id: "term", anchor: createSourceAnchor({ part: "word/document.xml", paragraphIndex: 1, expectedText: second }), start: second.indexOf("five"), end: second.indexOf("five") + 4, replacementText: "two" }),
    ]);
    expect(result.validation).toMatchObject({ anchorsValidated: 2, revisionsWritten: 4, commentsWritten: 2 });
  });

  it("renders and reopens every real Test NDA without corrupting its package", async () => {
    const directory = join(process.cwd(), "Test NDAs");
    const files = (await readdir(directory)).filter((name) => name.endsWith(".docx"));
    expect(files.length).toBeGreaterThanOrEqual(8);
    for (const filename of files) {
      const bytes = new Uint8Array(await readFile(join(directory, filename)));
      const input = await JSZip.loadAsync(bytes, { checkCRC32: true });
      const xml = await input.file("word/document.xml")!.async("string");
      const paragraphs = Array.from(xml.matchAll(/<w:p(?:\s[^>]*)?>[\s\S]*?<\/w:p>/g));
      const candidateIndex = paragraphs.findIndex((match) => {
        const paragraph = match[0];
        return !/<w:(?:fldChar|instrText|hyperlink|ins|del|moveFrom|moveTo)\b/.test(paragraph) && /<w:t(?:\s[^>]*)?>[^<]{6,}<\/w:t>/.test(paragraph);
      });
      expect(candidateIndex, filename).toBeGreaterThanOrEqual(0);
      const text = Array.from(paragraphs[candidateIndex][0].matchAll(/<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>|<w:tab\s*\/>/g))
        .map((match) => match[1] === undefined ? "\t" : match[1].replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'"))
        .join("");
      const end = Math.min(text.length, Math.max(1, text.indexOf(" ") > 0 ? text.indexOf(" ") : text.length));
      const result = await renderDocumentRedline(bytes, [operation(text, {
        id: filename,
        anchor: createSourceAnchor({ part: "word/document.xml", paragraphIndex: candidateIndex, expectedText: text }),
        start: 0,
        end,
        replacementText: text.slice(0, end),
      })]);
      const output = await JSZip.loadAsync(result.bytes, { checkCRC32: true });
      expect(await output.file("word/document.xml")!.async("string"), filename).toContain("<w:commentReference");
      expect(await output.file("word/comments.xml")!.async("string"), filename).toContain("Removed under house residuals rule");
    }
  });
});
