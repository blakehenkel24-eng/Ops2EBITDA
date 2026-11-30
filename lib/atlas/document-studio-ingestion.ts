import type { DocumentStudioTable, DocumentStudioTenantContext } from "./document-studio-store";
import type { StoredDocument } from "./document-studio-storage";

export type IngestionVersionKind = "inbound" | "redline" | "executed" | "playbook" | "other";

type Store = {
  insert<T extends Record<string, unknown>>(context: DocumentStudioTenantContext, table: DocumentStudioTable, row: T): Promise<T & Record<string, unknown> & { org_id: string; owner_id: string }>;
};

type Storage = {
  upload(context: DocumentStudioTenantContext, objectId: string, filename: string, bytes: Uint8Array, mediaType: string): Promise<StoredDocument>;
  delete(context: DocumentStudioTenantContext, path: string): Promise<void>;
};

const VERSION_KINDS = new Set<IngestionVersionKind>(["inbound", "redline", "executed", "playbook", "other"]);

export async function persistDocumentStudioUpload(input: {
  context: DocumentStudioTenantContext;
  store: Store;
  storage: Storage;
  collectionId: string;
  filename: string;
  mediaType: string;
  bytes: Uint8Array;
  versionKind: IngestionVersionKind;
  documentType?: string;
  counterparty?: string;
}) {
  if (!input.collectionId.trim()) throw new Error("Document Studio ingestion requires collectionId");
  if (!VERSION_KINDS.has(input.versionKind)) throw new Error("Document Studio ingestion version kind is invalid");
  const objectId = crypto.randomUUID();
  let stored: StoredDocument | null = null;
  try {
    stored = await input.storage.upload(input.context, objectId, input.filename, input.bytes, input.mediaType);
    const document = await input.store.insert(input.context, "document_studio_documents", {
      collection_id: input.collectionId,
      filename: input.filename,
      media_type: input.mediaType,
      byte_size: stored.byteSize,
      sha256: stored.sha256,
      storage_path: stored.path,
      document_type: input.documentType || "nda",
      counterparty: input.counterparty || null,
      status: "processing",
    });
    if (typeof document.id !== "string") throw new Error("Document Studio ingestion did not receive document id");
    const version = await input.store.insert(input.context, "document_studio_document_versions", {
      document_id: document.id,
      version_kind: input.versionKind,
      version_number: 1,
      storage_path: stored.path,
      sha256: stored.sha256,
    });
    return { document, version, stored };
  } catch {
    if (stored) await input.storage.delete(input.context, stored.path).catch(() => undefined);
    throw new Error("Document Studio ingestion failed");
  }
}
