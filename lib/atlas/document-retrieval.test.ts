import { describe, expect, it } from "vitest";
import { retrieveDocumentPassages } from "./document-retrieval";

describe("document precedent retrieval", () => {
  it("finds relevant evidence across later corpus sources instead of truncating by upload order", () => {
    const sources = Array.from({ length: 40 }, (_, index) => ({ id: `DOC-${index + 1}`, filename: `nda-${index + 1}.docx`, text: index === 39 ? "EVIDENCE kind=tracked-deletion\n\nResiduals and unaided memory were removed." : `Unrelated confidentiality paragraph ${index}.` }));
    const result = retrieveDocumentPassages("Have we removed residuals language?", sources, { limit: 5, maxChars: 2_000 });
    expect(result[0]).toMatchObject({ sourceId: "DOC-40" });
    expect(result.map((item) => item.text).join(" ")).toContain("Residuals");
  });

  it("honors passage and character bounds", () => {
    const result = retrieveDocumentPassages("term", [{ id: "one", filename: "one", text: "term a\n\nterm b\n\nterm c" }], { limit: 2, maxChars: 20 });
    expect(result).toHaveLength(2);
    expect(result.reduce((sum, item) => sum + item.text.length, 0)).toBeLessThanOrEqual(20);
  });
});
