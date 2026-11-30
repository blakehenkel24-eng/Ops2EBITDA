import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ generateAtlasText: vi.fn() }));
vi.mock("@/lib/atlas/llm", () => ({ generateAtlasText: mocks.generateAtlasText }));
import { POST } from "./route";

function request() {
  return new Request("http://localhost/api/atlas/document-studio/knowledge-chat", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question: "What term?", sources: [{ id: "DOC-1", filename: "prior.docx", text: "Confidentiality survives for two years." }], framework: { name: "House" } }) });
}

describe("document knowledge chat", () => {
  beforeEach(() => mocks.generateAtlasText.mockReset());
  it("returns verified citations", async () => {
    mocks.generateAtlasText.mockResolvedValue(JSON.stringify({ answer: "Prior NDA used two years.", citations: [{ sourceId: "DOC-1", quote: "Confidentiality survives for two years." }] }));
    const response = await POST(request());
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({ citations: [{ filename: "prior.docx" }] });
  });
  it("rejects invented quotes", async () => {
    mocks.generateAtlasText.mockResolvedValue(JSON.stringify({ answer: "Unsupported", citations: [{ sourceId: "DOC-1", quote: "three years" }] }));
    const response = await POST(request());
    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toEqual({ error: "Atlas returned an unsupported citation" });
  });
});
