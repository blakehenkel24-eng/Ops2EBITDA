// Optional Mistral OCR for PDFs: preserves tables as markdown. Returns null on any failure
// so callers fall back to plain-text extraction.
const OCR_URL = "https://api.mistral.ai/v1/ocr";

function intEnv(name: string, fallback: number): number {
  const n = Number(process.env[name]);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : fallback;
}

export async function ocrPdfToMarkdown(bytes: Uint8Array): Promise<string | null> {
  const apiKey = process.env.MISTRAL_API_KEY;
  if (!apiKey) return null;
  const maxBytes = intEnv("MISTRAL_OCR_MAX_BYTES", 20 * 1024 * 1024);
  const maxPages = intEnv("MISTRAL_OCR_MAX_PAGES", 60);
  const timeoutMs = intEnv("MISTRAL_OCR_TIMEOUT_MS", 60_000);
  if (bytes.byteLength === 0 || bytes.byteLength > maxBytes) return null;

  try {
    const res = await fetch(OCR_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({
        model: process.env.MISTRAL_OCR_MODEL || "mistral-ocr-latest",
        document: {
          type: "document_url",
          document_url: `data:application/pdf;base64,${Buffer.from(bytes).toString("base64")}`,
        },
        pages: Array.from({ length: maxPages }, (_, i) => i),
        include_image_base64: false,
      }),
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { pages?: { index?: number; markdown?: string }[] };
    const pages = (data.pages ?? []).filter((p) => p.markdown?.trim());
    if (!pages.length) return null;
    return pages
      .slice(0, maxPages)
      .map((p, i) => `--- Page ${(p.index ?? i) + 1} ---\n${p.markdown!.trim()}`)
      .join("\n\n");
  } catch {
    return null;
  }
}
