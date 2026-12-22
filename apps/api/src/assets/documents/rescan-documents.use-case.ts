import { createHash, randomUUID } from 'node:crypto';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { AuditService } from '../../audit/audit.service';
import type { RequestOrigin } from '../../common/app-request';
import { PrismaService } from '../../database/prisma.service';
import { AssetDocumentRepository } from './asset-document.repository';
import type { QuarantineCursor, QuarantinedDocument } from './asset-document.repository';
import { DOCUMENT_STORE } from './document-store';
import type { DocumentStore, StoredFileRef } from './document-store';
import { FILE_SCANNER } from './file-scanner';
import type { FileScanner } from './file-scanner';

/** Enough to clear a backlog in a few runs without holding the scanner for long. */
const BATCH_SIZE = 50;

/** Only what the store needs to find the bytes. */
function storedFile(document: QuarantinedDocument): StoredFileRef {
  return { kind: document.kind, storageName: document.storageName };
}

export interface RescanSummary {
  /** Files the scanner was asked about. */
  readonly scanned: number;
  readonly clean: number;
  readonly infected: number;
  /** Files that stay quarantined: no verdict, unreadable, or changed since upload. */
  readonly pending: number;
}

/**
 * Rescans quarantined uploads (H-02, DOC-3). A file is released only when the bytes on disk are
 * still the bytes that were uploaded and the scanner passes them. An infected file keeps its row
 * for history; its bytes are deleted. Each verdict is audited without the file name.
 */
@Injectable()
export class RescanDocumentsUseCase {
  private readonly logger = new Logger(RescanDocumentsUseCase.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly documents: AssetDocumentRepository,
    @Inject(DOCUMENT_STORE) private readonly storage: DocumentStore,
    private readonly audit: AuditService,
    @Inject(FILE_SCANNER) private readonly scanner: FileScanner,
  ) {}

  /**
   * Where the next run starts. Files that never leave quarantine (missing bytes, no verdict)
   * would otherwise fill every batch and hide newer uploads for good. Per process; a restart
   * simply starts again from the oldest file.
   */
  private cursor: QuarantineCursor | undefined;

  async rescanQuarantined(): Promise<RescanSummary> {
    const summary = { scanned: 0, clean: 0, infected: 0, pending: 0 };
    // No request behind a scheduled run, so the run gets its own trace id for the audit rows.
    const origin = { traceId: randomUUID(), ipAddress: undefined, userAgent: undefined };
    const batch = await this.nextBatch();
    const last = batch.at(-1);
    this.cursor = last === undefined ? undefined : { uploadedAt: last.uploadedAt, id: last.id };
    for (const document of batch) {
      const bytes = await this.readIntact(document);
      if (bytes === null) {
        summary.pending += 1;
        continue;
      }
      summary.scanned += 1;
      const verdict = await this.scanner.scan(bytes);
      if (verdict === 'unavailable') {
        summary.pending += 1;
        continue;
      }
      if (await this.record(document, verdict === 'clean' ? 'CLEAN' : 'INFECTED', origin)) {
        summary[verdict] += 1;
      }
    }
    return summary;
  }

  /** Up to BATCH_SIZE files after the cursor, wrapping round to the oldest at the end. */
  private async nextBatch(): Promise<QuarantinedDocument[]> {
    const tail = await this.documents.listQuarantined(BATCH_SIZE, this.cursor);
    if (tail.length === BATCH_SIZE || this.cursor === undefined) return tail;
    const seen = new Set(tail.map((document) => document.id));
    const head = await this.documents.listQuarantined(BATCH_SIZE - tail.length);
    return [...tail, ...head.filter((document) => !seen.has(document.id))];
  }

  /** The stored bytes, or null when they are missing or no longer match the upload's hash. */
  private async readIntact(document: QuarantinedDocument): Promise<Buffer | null> {
    let bytes: Buffer;
    try {
      bytes = await this.storage.read(storedFile(document));
    } catch {
      this.skip(document, 'FILE_UNREADABLE');
      return null;
    }
    if (createHash('sha256').update(bytes).digest('hex') !== document.sha256) {
      this.skip(document, 'CHECKSUM_MISMATCH');
      return null;
    }
    return bytes;
  }

  private skip(document: QuarantinedDocument, reason: string): void {
    this.logger.warn({ event: 'documents.rescan_skipped', documentId: document.id, reason });
  }

  private async record(
    document: QuarantinedDocument,
    scanStatus: 'CLEAN' | 'INFECTED',
    origin: RequestOrigin,
  ): Promise<boolean> {
    const recorded = await this.prisma.$transaction(async (transaction) => {
      if (!(await this.documents.recordVerdict(transaction, document.id, scanStatus))) {
        // Removed or decided while it was being scanned: nothing to record.
        return false;
      }
      await this.audit.record(transaction, {
        action: 'asset.document.scan',
        entityType: 'asset',
        entityId: document.assetId,
        outcome: 'SUCCESS',
        metadata: { documentId: document.id, scanStatus: scanStatus.toLowerCase() },
        origin,
      });
      return true;
    });
    if (recorded && scanStatus === 'INFECTED') {
      // After the commit, so a failed write never leaves a row pointing at deleted bytes.
      try {
        await this.storage.remove(storedFile(document));
      } catch {
        // The row already says infected, so the bytes can never be downloaded. An operator must
        // delete them; the rest of the batch still gets its verdicts.
        this.logger.error({
          event: 'documents.infected_bytes_not_removed',
          documentId: document.id,
        });
      }
    }
    return recorded;
  }
}
