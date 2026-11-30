import { describe, expect, it, vi } from "vitest";
import { createDocumentStudioStore, type DocumentStudioTenantContext } from "./document-studio-store";

const tenant: DocumentStudioTenantContext = {
  orgId: "11111111-1111-1111-1111-111111111111",
  userId: "22222222-2222-2222-2222-222222222222",
  accessToken: "user-jwt",
};

describe("Document Studio store", () => {
  it("fails closed before fetch when tenant identity is missing", async () => {
    const request = vi.fn();
    const store = createDocumentStudioStore({ supabaseUrl: "https://db.test", anonKey: "anon", fetch: request });
    await expect(store.list({ ...tenant, orgId: "" }, "document_studio_documents")).rejects.toThrow("tenant orgId");
    await expect(store.list({ ...tenant, userId: "" }, "document_studio_documents")).rejects.toThrow("tenant userId");
    await expect(store.list({ ...tenant, accessToken: "" }, "document_studio_documents")).rejects.toThrow("tenant accessToken");
    expect(request).not.toHaveBeenCalled();
  });

  it("adds authoritative tenant fields and user JWT on insert", async () => {
    const request = vi.fn().mockResolvedValue(new Response(JSON.stringify([{ id: "c1", name: "NDAs", org_id: tenant.orgId, owner_id: tenant.userId }]), { status: 201 }));
    const store = createDocumentStudioStore({ supabaseUrl: "https://db.test/", anonKey: "anon", fetch: request });
    await store.insert(tenant, "document_studio_collections", { name: "NDAs", org_id: "attacker", owner_id: "attacker" });
    const [url, init] = request.mock.calls[0];
    expect(url).toBe("https://db.test/rest/v1/document_studio_collections");
    expect(init.headers.authorization).toBe("Bearer user-jwt");
    expect(JSON.parse(init.body)).toMatchObject({ org_id: tenant.orgId, owner_id: tenant.userId });
  });

  it("tenant-scopes reads and updates and strips identity changes", async () => {
    const request = vi.fn().mockImplementation(async () => new Response("[]", { status: 200 }));
    const store = createDocumentStudioStore({ supabaseUrl: "https://db.test", anonKey: "anon", fetch: request });
    await store.list(tenant, "document_studio_documents", "id,filename");
    await store.update(tenant, "document_studio_documents", "doc 1", { status: "ready", org_id: "other", owner_id: "other" });
    expect(request.mock.calls[0][0]).toContain(`org_id=eq.${tenant.orgId}`);
    expect(request.mock.calls[1][0]).toContain("id=eq.doc%201");
    expect(JSON.parse(request.mock.calls[1][1].body)).toEqual({ status: "ready" });
  });

  it("does not expose PostgREST response body in errors", async () => {
    const request = vi.fn().mockResolvedValue(new Response('{"message":"secret clause text"}', { status: 400 }));
    const store = createDocumentStudioStore({ supabaseUrl: "https://db.test", anonKey: "anon", fetch: request });
    await expect(store.list(tenant, "document_studio_clauses")).rejects.toThrow("(400)");
    await expect(store.list(tenant, "document_studio_clauses")).rejects.not.toThrow("secret clause text");
  });
});
