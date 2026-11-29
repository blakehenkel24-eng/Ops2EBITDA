import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ocrPdfToMarkdown } from "./pdf-ocr";

const bytes = new Uint8Array([1, 2, 3]);

describe("ocrPdfToMarkdown", () => {
  beforeEach(() => {
    process.env.MISTRAL_API_KEY = "k";
  });
  afterEach(() => {
    delete process.env.MISTRAL_API_KEY;
    delete process.env.MISTRAL_OCR_MAX_BYTES;
    vi.unstubAllGlobals();
  });

  it("returns null without a key", async () => {
    delete process.env.MISTRAL_API_KEY;
    const f = vi.fn();
    vi.stubGlobal("fetch", f);
    expect(await ocrPdfToMarkdown(bytes)).toBeNull();
    expect(f).not.toHaveBeenCalled();
  });

  it("joins page markdown with markers", async () => {
    const f = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ pages: [{ index: 0, markdown: "| a | b |" }, { index: 1, markdown: "text" }] })),
    );
    vi.stubGlobal("fetch", f);
    const out = await ocrPdfToMarkdown(bytes);
    expect(out).toBe("--- Page 1 ---\n| a | b |\n\n--- Page 2 ---\ntext");
    const body = JSON.parse(f.mock.calls[0][1].body);
    expect(body.model).toBe("mistral-ocr-latest");
    expect(body.document.document_url).toMatch(/^data:application\/pdf;base64,/);
  });

  it("returns null on HTTP error", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("no", { status: 500 })));
    expect(await ocrPdfToMarkdown(bytes)).toBeNull();
  });

  it("returns null on timeout/abort", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new DOMException("t", "TimeoutError")));
    expect(await ocrPdfToMarkdown(bytes)).toBeNull();
  });

  it("returns null over size cap", async () => {
    process.env.MISTRAL_OCR_MAX_BYTES = "2";
    const f = vi.fn();
    vi.stubGlobal("fetch", f);
    expect(await ocrPdfToMarkdown(bytes)).toBeNull();
    expect(f).not.toHaveBeenCalled();
  });
});
