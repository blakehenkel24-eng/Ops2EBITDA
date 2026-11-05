import { describe, expect, it, vi } from "vitest";
import { persistDocumentStudioUpload } from "./document-studio-ingestion";

const context = { orgId: "org", userId: "user", accessToken: "token" };

describe("Document Studio durable ingestion", () => {
  it("stores immutable bytes then tenant-scoped metadata and version", async () => {
    const insert = vi.fn().mockResolvedValueOnce({ id: "doc-1", org_id: "org", owner_id: "user" }).mockResolvedValueOnce({ id: "version-1", org_id: "org", owner_id: "user" });
    const upload = vi.fn().mockResolvedValue({ path: "org/user/object/nda.docx", sha256: "a".repeat(64), byteSize: 3 });
    const remove = vi.fn();
    const result = await persistDocumentStudioUpload({ context, store: { insert }, storage: { upload, delete: remove }, collectionId: "collection", filename: "nda.docx", mediaType: "application/docx", bytes: new Uint8Array([1, 2, 3]), versionKind: "redline" });
    expect(result.document.id).toBe("doc-1");
    expect(insert).toHaveBeenNthCalledWith(2, context, "document_studio_document_versions", expect.objectContaining({ document_id: "doc-1", version_kind: "redline", sha256: "a".repeat(64) }));
    expect(remove).not.toHaveBeenCalled();
  });

  it("deletes stored bytes when metadata persistence fails without leaking cause", async () => {
    const remove = vi.fn().mockResolvedValue(undefined);
    await expect(persistDocumentStudioUpload({ context, store: { insert: vi.fn().mockRejectedValue(new Error("secret row body")) }, storage: { upload: vi.fn().mockResolvedValue({ path: "org/user/object/nda.docx", sha256: "a".repeat(64), byteSize: 3 }), delete: remove }, collectionId: "collection", filename: "nda.docx", mediaType: "application/docx", bytes: new Uint8Array([1]), versionKind: "redline" })).rejects.toThrow("Document Studio ingestion failed");
    expect(remove).toHaveBeenCalledWith(context, "org/user/object/nda.docx");
  });
});
