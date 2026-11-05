export type DocumentStudioTenantContext = {
  orgId: string;
  userId: string;
  accessToken: string;
};

export type DocumentStudioTable =
  | "document_studio_collections"
  | "document_studio_documents"
  | "document_studio_document_versions"
  | "document_studio_clauses"
  | "document_studio_frameworks"
  | "document_studio_framework_rules"
  | "document_studio_rule_evidence"
  | "document_studio_jobs"
  | "document_studio_artifacts"
  | "document_studio_audit_events";

type Fetch = typeof fetch;

export type DocumentStudioStoreConfig = {
  supabaseUrl: string;
  anonKey: string;
  fetch?: Fetch;
};

export type TenantRow = Record<string, unknown> & { org_id: string; owner_id: string };

function required(value: string, name: string): string {
  const normalized = value.trim();
  if (!normalized) throw new Error(`Document Studio requires ${name}`);
  return normalized;
}

function tenant(context: DocumentStudioTenantContext): DocumentStudioTenantContext {
  return {
    orgId: required(context.orgId, "tenant orgId"),
    userId: required(context.userId, "tenant userId"),
    accessToken: required(context.accessToken, "tenant accessToken"),
  };
}

function safePath(url: string): string {
  return required(url, "supabaseUrl").replace(/\/$/, "");
}

export function createDocumentStudioStore(config: DocumentStudioStoreConfig) {
  const baseUrl = safePath(config.supabaseUrl);
  const anonKey = required(config.anonKey, "anonKey");
  const request = config.fetch ?? fetch;

  async function rest<T>(
    contextInput: DocumentStudioTenantContext,
    table: DocumentStudioTable,
    init: RequestInit,
    query = "",
  ): Promise<T> {
    const context = tenant(contextInput);
    const response = await request(`${baseUrl}/rest/v1/${table}${query}`, {
      ...init,
      headers: {
        apikey: anonKey,
        authorization: `Bearer ${context.accessToken}`,
        "content-type": "application/json",
        ...init.headers,
      },
    });
    if (!response.ok) {
      // Do not include response bodies: PostgREST errors can echo confidential values.
      throw new Error(`Document Studio storage request failed (${response.status})`);
    }
    if (response.status === 204) return undefined as T;
    return response.json() as Promise<T>;
  }

  return {
    async insert<T extends Record<string, unknown>>(
      contextInput: DocumentStudioTenantContext,
      table: DocumentStudioTable,
      row: T,
    ): Promise<T & TenantRow> {
      const context = tenant(contextInput);
      const body = { ...row, org_id: context.orgId, owner_id: context.userId };
      const rows = await rest<Array<T & TenantRow>>(context, table, {
        method: "POST",
        headers: { prefer: "return=representation" },
        body: JSON.stringify(body),
      });
      if (rows.length !== 1) throw new Error("Document Studio insert returned unexpected row count");
      return rows[0];
    },

    async list<T extends TenantRow>(
      contextInput: DocumentStudioTenantContext,
      table: DocumentStudioTable,
      select = "*",
    ): Promise<T[]> {
      const context = tenant(contextInput);
      const query = `?select=${encodeURIComponent(select)}&org_id=eq.${encodeURIComponent(context.orgId)}`;
      return rest<T[]>(context, table, { method: "GET" }, query);
    },

    async update<T extends Record<string, unknown>>(
      contextInput: DocumentStudioTenantContext,
      table: DocumentStudioTable,
      id: string,
      patch: T,
    ): Promise<(T & TenantRow)[]> {
      const context = tenant(contextInput);
      const safePatch: Record<string, unknown> = { ...patch };
      delete safePatch.org_id;
      delete safePatch.owner_id;
      const query = `?id=eq.${encodeURIComponent(required(id, "record id"))}&org_id=eq.${encodeURIComponent(context.orgId)}`;
      return rest<(T & TenantRow)[]>(context, table, {
        method: "PATCH",
        headers: { prefer: "return=representation" },
        body: JSON.stringify(safePatch),
      }, query);
    },
  };
}
