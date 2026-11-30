import { beforeEach, describe, expect, it, vi } from "vitest";
import { Document, Packer, Paragraph } from "docx";
import JSZip from "jszip";

const mocks = vi.hoisted(() => ({ generateAtlasText: vi.fn() }));
vi.mock("@/lib/atlas/llm", () => ({ generateAtlasText: mocks.generateAtlasText }));
import { POST } from "./route";

async function request(reviewDecision?: "approved" | "comment-only") {
  const text = "Residuals may be retained in unaided memory.";
  const document = new Document({ sections: [{ children: [new Paragraph(text)] }] });
  const bytes = await Packer.toBuffer(document);
  const form = new FormData();
  form.append("file", new File([Uint8Array.from(bytes)], "inbound.docx", { type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" }));
  form.append("framework", JSON.stringify({ id: "fw-1", version: 1, name: "House", rules: [{ clause: "Residuals", position: "Reject", replacement: "Residuals may not be used.", comment: "House policy excludes residuals.", confidence: 0.95, reviewDecision }] }));
  return new Request("http://localhost/api/atlas/document-studio/redline", { method: "POST", body: form });
}

describe("Document Studio redline route", () => {
  beforeEach(() => mocks.generateAtlasText.mockReset());

  it("returns native tracked changes and comments", async () => {
    const sourceText = "Residuals may be retained in unaided memory.";
    mocks.generateAtlasText.mockResolvedValue(JSON.stringify({ edits: [{ sourceId: "p-1", sourceText, start: 0, end: sourceText.length, replacement: "Residuals may not be used.", ruleIndex: 0, reason: "House rule" }] }));
    const response = await POST(await request());
    expect(response.status).toBe(200);
    expect(response.headers.get("x-atlas-revisions")).toBe("2");
    expect(response.headers.get("x-atlas-comments")).toBe("1");
    const zip = await JSZip.loadAsync(new Uint8Array(await response.arrayBuffer()), { checkCRC32: true });
    expect(await zip.file("word/document.xml")!.async("string")).toContain("<w:del");
    expect(await zip.file("word/comments.xml")!.async("string")).toContain("House policy excludes residuals");
  });

  it("fails closed on invented source text", async () => {
    mocks.generateAtlasText.mockResolvedValue(JSON.stringify({ edits: [{ sourceId: "p-1", sourceText: "Invented", start: 0, end: 8, replacement: "x", ruleIndex: 0, reason: "x" }] }));
    const response = await POST(await request());
    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toEqual({ error: "Atlas proposed an ungrounded or overlapping redline" });
  });

  it("renders reviewed comment-only rules as comments without revisions", async () => {
    const sourceText = "Residuals may be retained in unaided memory.";
    mocks.generateAtlasText.mockResolvedValue(JSON.stringify({ edits: [{ sourceId: "p-1", sourceText, start: 0, end: 9, replacement: "Residuals", ruleIndex: 0, reason: "Needs review" }] }));
    const response = await POST(await request("comment-only"));
    expect(response.status).toBe(200);
    expect(response.headers.get("x-atlas-revisions")).toBe("0");
    expect(response.headers.get("x-atlas-comments")).toBe("1");
    const zip = await JSZip.loadAsync(new Uint8Array(await response.arrayBuffer()));
    expect(await zip.file("word/document.xml")!.async("string")).not.toContain("<w:del ");
  });
});
