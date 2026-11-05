import { describe, expect, it } from "vitest";
import { pairDocumentVersions, type PairableDocument } from "./document-pairing";

const body = "Recipient shall keep Confidential Information secret and use it solely to evaluate the proposed transaction. Disclosure to representatives is permitted.";
function document(overrides: Partial<PairableDocument> & Pick<PairableDocument, "id" | "filename" | "status">): PairableDocument {
  return { text: body, hasRevisions: false, ...overrides };
}

describe("document version pairing", () => {
  it("groups filename variants deterministically and explains strong content evidence", () => {
    const docs = [
      document({ id: "final", filename: "Acme NDA - Executed.pdf", status: "executed" }),
      document({ id: "inbound", filename: "Acme_NDA_inbound.docx", status: "inbound" }),
    ];
    const first = pairDocumentVersions(docs);
    expect(first).toEqual(pairDocumentVersions([...docs].reverse()));
    expect(first[0]).toMatchObject({ documentIds: ["final", "inbound"], requiresConfirmation: false });
    expect(first[0].pairs[0].reasons).toContain("Exact normalized content hash");
  });

  it("uses native revision evidence to strengthen a redline candidate", () => {
    const inbound = document({ id: "a", filename: "Project Pine NDA inbound.docx", status: "inbound" });
    const redline = document({ id: "b", filename: "Project Pine NDA counsel markup.docx", status: "redline", hasRevisions: true,
      text: body.replace("secret", "strictly confidential") });
    const result = pairDocumentVersions([inbound, redline]);
    expect(result[0].pairs[0].reasons).toContain("Tracked-change evidence supports a redline variant");
    expect(result[0].pairs[0].confidence).toBeGreaterThanOrEqual(0.72);
  });

  it("confirmation-gates plausible but uncertain filename-only matches", () => {
    const result = pairDocumentVersions([
      document({ id: "a", filename: "Project Cedar NDA draft.docx", status: "inbound", text: "Short first draft terms alpha beta gamma." }),
      document({ id: "b", filename: "Project Cedar NDA final.docx", status: "executed", text: "Completely rewritten final language delta epsilon zeta." }),
    ]);
    expect(result[0]).toMatchObject({ requiresConfirmation: true });
    expect(result[0].pairs[0].confidence).toBeLessThan(0.72);
  });

  it("rejects false positives with generic NDA names and unrelated content", () => {
    const result = pairDocumentVersions([
      document({ id: "a", filename: "NDA draft.docx", status: "inbound", text: "Alpha manufacturing process disclosure and factory access." }),
      document({ id: "b", filename: "NDA final.docx", status: "executed", text: "Software customer data, source code, security, and privacy terms." }),
    ]);
    expect(result).toEqual([]);
  });

  it("never includes playbooks or templates in NDA version families", () => {
    const result = pairDocumentVersions([
      document({ id: "inbound", filename: "Acme NDA inbound.docx", status: "inbound" }),
      document({ id: "playbook", filename: "Acme NDA playbook.docx", status: "playbook" }),
      document({ id: "template", filename: "Acme NDA template.docx", status: "template" }),
    ]);
    expect(result).toEqual([]);
  });

  it("does not pair two documents with the same authoritative status", () => {
    expect(pairDocumentVersions([
      document({ id: "one", filename: "Acme NDA signed.docx", status: "executed" }),
      document({ id: "two", filename: "Acme NDA executed copy.docx", status: "executed" }),
    ])).toEqual([]);
  });
});
