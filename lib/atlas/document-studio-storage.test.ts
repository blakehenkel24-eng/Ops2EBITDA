import { describe, expect, it, vi } from "vitest";
import { createDocumentStudioStorage, sanitizeDocumentFilename, sha256Hex } from "./document-studio-storage";

const tenant = { orgId: "org_123", userId: "user_456", accessToken: "jwt" };

describe("Document Studio private storage", () => {
  it("sanitizes leaf filenames and hashes bytes", async () => {
    expect(sanitizeDocumentFilename("../../Target NDA (final).docx")).toBe("Target-NDA-final-.docx");
    expect(await sha256Hex(new TextEncoder().encode("hello"))).toBe("2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824");
  });

  it("uploads only to private tenant-owned paths with digest metadata", async () => {
    const request = vi.fn().mockResolvedValue(new Response("", { status: 200 }));
    const storage = createDocumentStudioStorage({ supabaseUrl: "https://db.test", anonKey: "anon", fetch: request });
    const result = await storage.upload(tenant, "doc_789", "Inbound NDA.docx", new Uint8Array([1, 2, 3]), "application/vnd.openxmlformats-officedocument.wordprocessingml.document");
    expect(result.path).toBe("org_123/user_456/doc_789/Inbound-NDA.docx");
    expect(result.sha256).toHaveLength(64);
    const [url, init] = request.mock.calls[0];
    expect(url).toContain("/storage/v1/object/document-studio-private/org_123/user_456/doc_789/Inbound-NDA.docx");
    expect(init.headers.authorization).toBe("Bearer jwt");
    expect(init.headers["x-upsert"]).toBe("false");
  });

  it("fails closed for missing identity and paths outside owner scope", async () => {
    const request = vi.fn();
    const storage = createDocumentStudioStorage({ supabaseUrl: "https://db.test", anonKey: "anon", fetch: request });
    await expect(storage.upload({ ...tenant, orgId: "" }, "doc", "a.docx", new Uint8Array([1]), "application/octet-stream")).rejects.toThrow("tenant orgId");
    await expect(storage.delete(tenant, "org_123/other/doc/a.docx")).rejects.toThrow("outside tenant scope");
    expect(request).not.toHaveBeenCalled();
  });

  it("creates bounded signed downloads and never public URLs", async () => {
    const request = vi.fn().mockResolvedValue(new Response(JSON.stringify({ signedURL: "/storage/v1/object/sign/document-studio-private/signed-token" }), { status: 200 }));
    const storage = createDocumentStudioStorage({ supabaseUrl: "https://db.test", anonKey: "anon", fetch: request });
    const signed = await storage.createSignedDownload(tenant, "org_123/user_456/doc/a.docx", 300);
    expect(signed.url).toContain("/object/sign/");
    expect(signed.url).not.toContain("/object/public/");
    await expect(storage.createSignedDownload(tenant, "org_123/user_456/doc/a.docx", 901)).rejects.toThrow("30-900");
  });

  it("deletes owned objects and does not leak storage response bodies", async () => {
    const ok = vi.fn().mockResolvedValue(new Response("", { status: 200 }));
    const storage = createDocumentStudioStorage({ supabaseUrl: "https://db.test", anonKey: "anon", fetch: ok });
    await storage.delete(tenant, "org_123/user_456/doc/a.docx");
    expect(ok.mock.calls[0][1].method).toBe("DELETE");

    const denied = vi.fn().mockResolvedValue(new Response("confidential-filename.docx", { status: 403 }));
    const deniedStorage = createDocumentStudioStorage({ supabaseUrl: "https://db.test", anonKey: "anon", fetch: denied });
    await expect(deniedStorage.delete(tenant, "org_123/user_456/doc/a.docx")).rejects.toThrow("(403)");
    await expect(deniedStorage.delete(tenant, "org_123/user_456/doc/a.docx")).rejects.not.toThrow("confidential-filename");
  });
});
