import {
  BlobServiceClient,
  StorageSharedKeyCredential,
  type ContainerClient,
} from '@azure/storage-blob';
import type { AzureBlobStorageConfig } from '../../config/app-config';
import type { AssetDocumentKind } from '../../generated/prisma/enums';
import type { DocumentStore, StoredFileRef } from './document-store';
import { assertStorageName } from './document-storage';
import { MAX_PDF_BYTES } from './file-checks';

/** The container suffix for each document kind; the prefix comes from configuration. */
const CONTAINER_SUFFIX: Readonly<Record<AssetDocumentKind, string>> = {
  IMAGE: 'asset-images',
  INVOICE: 'invoices',
  DOCUMENT: 'documents',
  SERVICE_REPORT: 'maintenance-reports',
};

/** One private container per document kind: `<prefix>-<suffix>`. */
export function documentContainerNames(
  prefix: string,
): Readonly<Record<AssetDocumentKind, string>> {
  return {
    IMAGE: `${prefix}-${CONTAINER_SUFFIX.IMAGE}`,
    INVOICE: `${prefix}-${CONTAINER_SUFFIX.INVOICE}`,
    DOCUMENT: `${prefix}-${CONTAINER_SUFFIX.DOCUMENT}`,
    SERVICE_REPORT: `${prefix}-${CONTAINER_SUFFIX.SERVICE_REPORT}`,
  };
}

// Bounded retries, so a dead endpoint fails a request (and readiness) in seconds, not minutes.
const RETRY_OPTIONS = { maxTries: 3, tryTimeoutInMs: 10_000, maxRetryDelayInMs: 2_000 };

/**
 * Document bytes in Azure Blob Storage, or Azurite locally (STO-1, STO-3). Blobs are named by
 * the generated UUID already stored in PostgreSQL; display names, metadata, scan status,
 * permissions and audit rows never leave the database. Containers are private: the store
 * creates them without public access and refuses to start if one allows it (T159).
 */
export class AzureBlobDocumentStore implements DocumentStore {
  constructor(
    private readonly containers: Readonly<Record<AssetDocumentKind, ContainerClient>>,
    /** Largest file the API accepts; a bigger blob was not written by this API. */
    private readonly maxBytes: number = MAX_PDF_BYTES,
  ) {}

  /** A store for the configured account, signing every request with its shared key. */
  static fromConfig(config: AzureBlobStorageConfig): AzureBlobDocumentStore {
    const service = new BlobServiceClient(
      config.endpoint,
      new StorageSharedKeyCredential(config.accountName, config.accountKey),
      { retryOptions: RETRY_OPTIONS },
    );
    const names = documentContainerNames(config.containerPrefix);
    return new AzureBlobDocumentStore({
      IMAGE: service.getContainerClient(names.IMAGE),
      INVOICE: service.getContainerClient(names.INVOICE),
      DOCUMENT: service.getContainerClient(names.DOCUMENT),
      SERVICE_REPORT: service.getContainerClient(names.SERVICE_REPORT),
    });
  }

  /** Creates missing containers as private, then fails closed on any with public access. */
  async prepare(): Promise<void> {
    for (const container of Object.values(this.containers)) {
      // No access option: a new container is private.
      await container.createIfNotExists();
      const policy = await container.getAccessPolicy();
      if (policy.blobPublicAccess !== undefined) {
        throw new Error('Refused a document container with public access');
      }
    }
  }

  async write(file: StoredFileRef, bytes: Buffer): Promise<void> {
    assertStorageName(file.storageName);
    // If-None-Match: * makes the upload fail rather than overwrite an existing blob.
    await this.containers[file.kind]
      .getBlockBlobClient(file.storageName)
      .uploadData(bytes, { conditions: { ifNoneMatch: '*' } });
  }

  async read(file: StoredFileRef): Promise<Buffer> {
    assertStorageName(file.storageName);
    const blob = this.containers[file.kind].getBlobClient(file.storageName);
    const size = (await blob.getProperties()).contentLength ?? 0;
    // Checked before downloading, so a planted oversized blob cannot exhaust memory.
    if (size > this.maxBytes) {
      throw new Error('Refused a stored file larger than the upload limit');
    }
    if (size === 0) {
      return Buffer.alloc(0);
    }
    return blob.downloadToBuffer(0, size);
  }

  async remove(file: StoredFileRef): Promise<void> {
    assertStorageName(file.storageName);
    await this.containers[file.kind].getBlobClient(file.storageName).deleteIfExists();
  }

  /** Every container must answer with the configured credentials. */
  async checkReady(): Promise<void> {
    for (const container of Object.values(this.containers)) {
      await container.getProperties();
    }
  }
}
