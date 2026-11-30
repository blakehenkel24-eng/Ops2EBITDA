import { beforeEach, describe, expect, it, vi } from "vitest";
import { Document, Packer, Paragraph } from "docx";
import { createSourceAnchor, renderDocumentRedline } from "@/lib/atlas/document-redline";

const mocks = vi.hoisted(() => ({ generateAtlasText: vi.fn() }));
vi.mock("@/lib/atlas/llm", () => ({ generateAtlasText: mocks.generateAtlasText }));

import { POST } from "./route";

async function makeRequest() {
  const document = new Document({ sections: [{ children: [new Paragraph("Confidentiality obligations survive for two years.")] }] });
  const bytes = await Packer.toBuffer(document);
  const form = new FormData();
  form.append("files", new File([Uint8Array.from(bytes)], "prior-nda.docx", { type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" }));
  return new Request("http://localhost/api/atlas/document-studio/framework", { method: "POST", body: form });
}

describe("Document Studio framework route", () => {
  beforeEach(() => mocks.generateAtlasText.mockReset());

  it("builds a source-grounded proposed framework", async () => {
    mocks.generateAtlasText.mockResolvedValue(JSON.stringify({
      name: "House NDA Framework",
      summary: "Two-year confidentiality position.",
      rules: [{ clause: "Confidentiality term", position: "Use two years.", replacement: "two years", comment: "Aligns term with house position.", confidence: 0.9, evidence: [{ sourceId: "DOC-1", quote: "Confidentiality obligations survive for two years.", kind: "final-language" }] }],
    }));
    const response = await POST(await makeRequest());
    const body = await response.json();
    expect(response.status).toBe(200);
    expect(body.framework).toMatchObject({ status: "proposed", documentCount: 1, name: "House NDA Framework" });
    expect(body.framework.rules[0].sourceIds).toEqual(["DOC-1"]);
  });

  it("rejects invented source citations", async () => {
    mocks.generateAtlasText.mockResolvedValue(JSON.stringify({
      name: "Bad",
      summary: "Bad source.",
      rules: [{ clause: "Residuals", position: "Reject.", replacement: "", comment: "Not supported.", confidence: 0.9, evidence: [{ sourceId: "DOC-999", quote: "Invented", kind: "deletion" }] }],
    }));
    const response = await POST(await makeRequest());
    expect(response.status).toBe(500);
    await expect(response.json()).resolves.toEqual({ error: "Atlas returned unsupported framework evidence" });
  });

  it("feeds native deletions, insertions, and Word comments into framework learning", async () => {
    const original = "Residuals may be retained.";
    const document = new Document({ sections: [{ children: [new Paragraph(original)] }] });
    const bytes = new Uint8Array(await Packer.toBuffer(document));
    const redlined = await renderDocumentRedline(bytes, [{
      id: "edit-1", anchor: createSourceAnchor({ part: "word/document.xml", paragraphIndex: 0, expectedText: original }),
      start: 0, end: original.length, replacementText: "Residuals are prohibited.", author: "Partner",
      timestamp: "2026-07-01T10:00:00Z", frameworkVersionId: "prior", frameworkRuleId: "residuals",
      comment: { author: "Partner", text: "House position rejects residuals." },
    }]);
    const form = new FormData();
    form.append("files", new File([Uint8Array.from(redlined.bytes)], "prior-redline.docx", { type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" }));
    form.append("metadata", JSON.stringify([{ filename: "prior-redline.docx", status: "firm-redline" }]));
    mocks.generateAtlasText.mockResolvedValue(JSON.stringify({
      name: "Redline-learned framework", summary: "Reject residuals.", rules: [{ clause: "Residuals", position: "Reject residuals.", replacement: "Residuals are prohibited.", comment: "House position rejects residuals.", confidence: 0.99, evidence: [{ sourceId: "DOC-1", quote: "Residuals may be retained.", kind: "deletion" }] }],
    }));
    const response = await POST(new Request("http://localhost/api/atlas/document-studio/framework", { method: "POST", body: form }));
    expect(response.status).toBe(200);
    const prompt = mocks.generateAtlasText.mock.calls[0][0].messages[0].content as string;
    expect(prompt).toContain("status=firm-redline");
    expect(prompt).toContain("EVIDENCE kind=tracked-deletion outcome=rejected weight=1");
    expect(prompt).toContain("EVIDENCE kind=tracked-insertion outcome=proposed weight=0.9");
    expect(prompt).toContain("EVIDENCE kind=word-comment outcome=guidance weight=0.8");
    await expect(response.json()).resolves.toMatchObject({ framework: { rules: [{ evidence: [{ kind: "deletion" }] }] } });
  });

  it("supports recommended base template when user has no historical corpus", async () => {
    const form = new FormData();
    form.append("baseTemplate", "true");
    mocks.generateAtlasText.mockResolvedValue(JSON.stringify({ name: "Recommended starting framework", summary: "User approval required.", rules: [{ clause: "Residuals", position: "Remove broad residuals.", replacement: "", comment: "Align with approved residuals position.", confidence: 0.6, evidence: [{ sourceId: "BASE-TEMPLATE", quote: "Residuals: remove broad unaided-memory rights.", kind: "playbook" }] }] }));
    const response = await POST(new Request("http://localhost/api/atlas/document-studio/framework", { method: "POST", body: form }));
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({ framework: { documentCount: 1, knowledge: [{ id: "BASE-TEMPLATE", status: "playbook" }] } });
  });

  it("retries an incomplete model JSON response and returns the completed framework", async () => {
    const completed = JSON.stringify({
      name: "Recovered framework", summary: "Recovered after an incomplete response.",
      rules: [{ clause: "Confidentiality term", position: "Use two years.", replacement: "two years", comment: "House term.", confidence: 0.9, evidence: [{ sourceId: "DOC-1", quote: "Confidentiality obligations survive for two years.", kind: "final-language" }] }],
    });
    mocks.generateAtlasText.mockResolvedValueOnce('{"name":"Truncated').mockResolvedValueOnce(completed);
    const response = await POST(await makeRequest());
    expect(response.status).toBe(200);
    expect(mocks.generateAtlasText).toHaveBeenCalledTimes(2);
    expect(mocks.generateAtlasText.mock.calls[1][0].messages[0].content).toContain("previous response was incomplete");
    await expect(response.json()).resolves.toMatchObject({ framework: { name: "Recovered framework" } });
  });

  it("returns a useful error after two incomplete model responses", async () => {
    mocks.generateAtlasText.mockResolvedValue('{"name":"Truncated');
    const response = await POST(await makeRequest());
    expect(response.status).toBe(500);
    await expect(response.json()).resolves.toEqual({ error: "Atlas could not complete the framework analysis. Please retry; your uploaded files are still selected." });
  });
});
