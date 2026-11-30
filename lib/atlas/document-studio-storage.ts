import type { DocumentStudioTenantContext } from "./document-studio-store";

type Fetch = typeof fetch;

export type DocumentStudioStorageConfig = {
  supabaseUrl: string;
  anonKey: string;
  bucket?: string;
  fetch?: Fetch;
};

export type StoredDocument = {
  path: string;
  sha256: string;
  byteSize: number;
};

const DEFAULT_BUCKET = "document-studio-private";
const MIN_SIGNED_URL_TTL_SECONDS = 30;
const MAX_SIGNED_URL_TTL_SECONDS = 900;

function required(value: string, name: string): string {
  const normalized = value.trim();
  if (!normalized) throw new Error(`Document Studio storage requires ${name}`);
  return normalized;
}

function context(input: DocumentStudioTenantContext): DocumentStudioTenantContext {
  return {
    orgId: required(input.orgId, "tenant orgId"),
    userId: required(input.userId, "tenant userId"),
    accessToken: required(input.accessToken, "tenant accessToken"),
  };
}

function segment(value: string, name: string): string {
  const normalized = required(value, name);
  if (!/^[a-zA-Z0-9_-]+$/.test(normalized)) {
    throw new Error(`Document Studio storage ${name} contains unsafe characters`);
  }
  return normalized;
}

export function sanitizeDocumentFilename(filename: string): string {
  const leaf = required(filename, "filename").split(/[\\/]/).pop() ?? "";
  const clean = leaf
    .normalize("NFKC")
    .replace(/[^a-zA-Z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 160);
  if (!clean || clean === "." || clean === "..") {
    throw new Error("Document Studio storage filename is unsafe");
  }
  return clean;
}

export async function sha256Hex(bytes: Uint8Array): Promise<string> {
  // Copy into an owned ArrayBuffer; callers may provide SharedArrayBuffer-backed views.
  const digest = await crypto.subtle.digest("SHA-256", Uint8Array.from(bytes));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function storagePath(tenant: DocumentStudioTenantContext, objectId: string, filename: string): string {
  return [
    segment(tenant.orgId, "orgId"),
    segment(tenant.userId, "userId"),
    segment(objectId, "objectId"),
    sanitizeDocumentFilename(filename),
  ].join("/");
}

function assertOwnedPath(tenant: DocumentStudioTenantContext, path: string): string {
  const prefix = `${segment(tenant.orgId, "orgId")}/${segment(tenant.userId, "userId")}/`;
  if (!path.startsWith(prefix) || path.includes("..") || path.includes("\\") || path.includes("//")) {
    throw new Error("Document Studio storage path is outside tenant scope");
  }
  return path;
}

export function createDocumentStudioStorage(config: DocumentStudioStorageConfig) {
  const baseUrl = required(config.supabaseUrl, "supabaseUrl").replace(/\/$/, "");
  const anonKey = required(config.anonKey, "anonKey");
  const bucket = segment(config.bucket ?? DEFAULT_BUCKET, "bucket");
  const request = config.fetch ?? fetch;

  async function call(tenantInput: DocumentStudioTenantContext, suffix: string, init: RequestInit): Promise<Response> {
    const tenant = context(tenantInput);
    const response = await request(`${baseUrl}/storage/v1/${suffix}`, {
      ...init,
      headers: {
        apikey: anonKey,
        authorization: `Bearer ${tenant.accessToken}`,
        ...init.headers,
      },
    });
    if (!response.ok) {
      // Storage errors may echo object names or content. Never include response body.
      throw new Error(`Document Studio storage request failed (${response.status})`);
    }
    return response;
  }

  return {
    async upload(
      tenantInput: DocumentStudioTenantContext,
      objectId: string,
      filename: string,
      bytes: Uint8Array,
      mediaType: string,
    ): Promise<StoredDocument> {
      const tenant = context(tenantInput);
      if (bytes.byteLength === 0) throw new Error("Document Studio storage refuses empty files");
      const path = storagePath(tenant, objectId, filename);
      const sha256 = await sha256Hex(bytes);
      await call(tenant, `object/${bucket}/${path.split("/").map(encodeURIComponent).join("/")}`, {
        method: "POST",
        headers: {
          "content-type": required(mediaType, "mediaType"),
          "x-upsert": "false",
          "x-content-sha256": sha256,
        },
        body: bytes as BodyInit,
      });
      return { path, sha256, byteSize: bytes.byteLength };
    },

    async createSignedDownload(
      tenantInput: DocumentStudioTenantContext,
      pathInput: string,
      expiresInSeconds: number,
    ): Promise<{ url: string; expiresInSeconds: number }> {
      const tenant = context(tenantInput);
      const path = assertOwnedPath(tenant, pathInput);
      if (!Number.isInteger(expiresInSeconds) || expiresInSeconds < MIN_SIGNED_URL_TTL_SECONDS || expiresInSeconds > MAX_SIGNED_URL_TTL_SECONDS) {
        throw new Error(`Signed download TTL must be ${MIN_SIGNED_URL_TTL_SECONDS}-${MAX_SIGNED_URL_TTL_SECONDS} seconds`);
      }
      const response = await call(tenant, `object/sign/${bucket}/${path.split("/").map(encodeURIComponent).join("/")}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ expiresIn: expiresInSeconds }),
      });
      const payload = await response.json() as { signedURL?: unknown };
      if (typeof payload.signedURL !== "string" || !payload.signedURL.startsWith("/storage/v1/object/sign/")) {
        throw new Error("Document Studio storage returned invalid signed URL");
      }
      return { url: `${baseUrl}${payload.signedURL}`, expiresInSeconds };
    },

    async delete(tenantInput: DocumentStudioTenantContext, pathInput: string): Promise<void> {
      const tenant = context(tenantInput);
      const path = assertOwnedPath(tenant, pathInput);
      await call(tenant, `object/${bucket}/${path.split("/").map(encodeURIComponent).join("/")}`, { method: "DELETE" });
    },
  };
}
