import type { AppConfig } from '../../config/app-config';
import type { AssetDocumentKind } from '../../generated/prisma/enums';
import { AzureBlobDocumentStore } from './azure-blob-document-store';
import { FilesystemDocumentStore } from './document-storage';

export const DOCUMENT_STORE = Symbol('DOCUMENT_STORE');

/**
 * Names one stored file. The storage name is always a generated UUID, never anything a user
 * typed; the kind lets a store keep kinds apart (for example one private blob container each).
 */
export interface StoredFileRef {
  readonly kind: AssetDocumentKind;
  readonly storageName: string;
}

/**
 * Where the bytes of asset documents live: images, invoices, supporting documents and
 * maintenance service reports. Metadata, scan status, permissions and audit rows stay in
 * PostgreSQL; a store only holds bytes. Implementations refuse names that are not UUIDs.
 */
export interface DocumentStore {
  /** Stores new bytes; never overwrites an existing file. */
  write(file: StoredFileRef, bytes: Buffer): Promise<void>;
  /** The whole file: uploads are at most 10 MB, so this is bounded. */
  read(file: StoredFileRef): Promise<Buffer>;
  /** Deletes the file; deleting one that is already gone is not an error. */
  remove(file: StoredFileRef): Promise<void>;
  /** Fails when the store cannot take a write right now (readiness, CC-07). */
  checkReady(): Promise<void>;
}

/**
 * The configured store, ready for use: filesystem by default, or Azure Blob Storage (Azurite
 * locally) when DOCUMENT_STORAGE_DRIVER=azure-blob. One store per environment: files written
 * under one driver are not read through the other, and moving them is separate work (STO-3).
 */
export async function createDocumentStore(
  config: Pick<AppConfig, 'documentStorage' | 'uploadDir'>,
): Promise<DocumentStore> {
  const storage = config.documentStorage;
  if (storage.driver === 'azure-blob') {
    const store = AzureBlobDocumentStore.fromConfig(storage);
    await store.prepare();
    return store;
  }
  const store = new FilesystemDocumentStore(config.uploadDir);
  await store.prepare();
  return store;
}
