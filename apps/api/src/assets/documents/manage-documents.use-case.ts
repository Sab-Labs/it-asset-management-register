import { createHash, randomUUID } from 'node:crypto';
import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { AuditService } from '../../audit/audit.service';
import { AppError, conflict, notFound } from '../../common/app-error';
import type { AuthContext, RequestOrigin } from '../../common/app-request';
import { PrismaService } from '../../database/prisma.service';
import type { AssetDocumentKind } from '../../generated/prisma/enums';
import { AssetQueriesUseCase } from '../use-cases/manage-asset.use-case';
import { AssetDocumentRepository } from './asset-document.repository';
import type { AssetDocumentRecord } from './asset-document.repository';
import { DOCUMENT_STORE } from './document-store';
import type { DocumentStore } from './document-store';
import { inspectFile } from './file-checks';
import type { DocumentKindCode } from './file-checks';
import { displayName } from './file-names';
import { FILE_SCANNER } from './file-scanner';
import type { FileScanner } from './file-scanner';

/** The most current documents one asset may hold (plan A.5, T76). */
export const MAX_DOCUMENTS_PER_ASSET = 50;

const KINDS: Readonly<Record<DocumentKindCode, AssetDocumentKind>> = {
  invoice: 'INVOICE',
  document: 'DOCUMENT',
  image: 'IMAGE',
};

export interface UploadedFile {
  readonly buffer: Buffer;
  readonly originalname: string;
}

/** A maintenance ticket's documents: a service report or an invoice (MNT-6). */
export type TicketDocumentKind = 'service_report' | 'invoice';

const TICKET_KINDS: Readonly<
  Record<TicketDocumentKind, { stored: AssetDocumentKind; checkedAs: DocumentKindCode }>
> = {
  service_report: { stored: 'SERVICE_REPORT', checkedAs: 'document' },
  invoice: { stored: 'INVOICE', checkedAs: 'invoice' },
};

/** Where an upload belongs, and what its audit row says. */
interface UploadTarget {
  readonly assetId: string;
  readonly maintenanceRequestId?: string;
  readonly action: 'asset.document.upload' | 'maintenance.document.upload';
  readonly entityType: 'asset' | 'maintenance_request';
  readonly entityId: string;
}

/**
 * Callers who may see maintenance tickets also see their documents on the asset; everyone else
 * gets the asset's own documents only (MNT-6). A department reader's ticket scope is the same as
 * its asset scope, so asset visibility (already checked) settles the rest.
 */
function seesTicketDocuments(auth: AuthContext): boolean {
  return (
    auth.permissions.has('maintenance.read') || auth.permissions.has('maintenance.read.department')
  );
}

@Injectable()
export class ManageDocumentsUseCase {
  constructor(
    private readonly prisma: PrismaService,
    private readonly documents: AssetDocumentRepository,
    private readonly assetQueries: AssetQueriesUseCase,
    @Inject(DOCUMENT_STORE) private readonly storage: DocumentStore,
    @Inject(FILE_SCANNER) private readonly scanner: FileScanner,
    private readonly audit: AuditService,
  ) {}

  async upload(
    auth: AuthContext,
    assetId: string,
    kind: DocumentKindCode,
    file: UploadedFile,
    origin: RequestOrigin,
  ): Promise<AssetDocumentRecord> {
    // The asset first: out of scope is 404 before anything about the file is revealed.
    await this.assetQueries.getById(auth, assetId, origin);
    return this.store(auth, KINDS[kind], kind, file, origin, {
      assetId,
      action: 'asset.document.upload',
      entityType: 'asset',
      entityId: assetId,
    });
  }

  /** For a ticket the caller may work on; the maintenance use case has checked that (MNT-6). */
  uploadForTicket(
    auth: AuthContext,
    ticket: { id: string; assetId: string },
    kind: TicketDocumentKind,
    file: UploadedFile,
    origin: RequestOrigin,
  ): Promise<AssetDocumentRecord> {
    const { stored, checkedAs } = TICKET_KINDS[kind];
    return this.store(auth, stored, checkedAs, file, origin, {
      assetId: ticket.assetId,
      maintenanceRequestId: ticket.id,
      action: 'maintenance.document.upload',
      entityType: 'maintenance_request',
      entityId: ticket.id,
    });
  }

  async list(
    auth: AuthContext,
    assetId: string,
    origin: RequestOrigin,
  ): Promise<AssetDocumentRecord[]> {
    await this.assetQueries.getById(auth, assetId, origin);
    return this.documents.listCurrent(assetId, seesTicketDocuments(auth));
  }

  listForTicket(ticketId: string): Promise<AssetDocumentRecord[]> {
    return this.documents.listForTicket(ticketId);
  }

  async download(
    auth: AuthContext,
    assetId: string,
    documentId: string,
    origin: RequestOrigin,
  ): Promise<{ document: AssetDocumentRecord; content: Buffer }> {
    await this.assetQueries.getById(auth, assetId, origin);
    return this.deliver(auth, assetId, documentId, origin, () =>
      this.documents.findCurrent(assetId, documentId, seesTicketDocuments(auth)),
    );
  }

  /**
   * A clean image of the asset itself, for showing on its page (DOC-6). Not audited: anyone
   * who may view it may also download it, and the download stays the audited way to take it.
   */
  async view(
    auth: AuthContext,
    assetId: string,
    documentId: string,
    origin: RequestOrigin,
  ): Promise<{ document: AssetDocumentRecord; content: Buffer }> {
    await this.assetQueries.getById(auth, assetId, origin);
    const document = await this.documents.findCurrent(assetId, documentId, false);
    // Anything but an image is never served inline, and this route does not reveal it exists.
    if (document === null || document.kind !== 'IMAGE') {
      throw notFound('Document not found');
    }
    // Fail closed: only images a scanner has passed are shown (T50, DOC-3).
    if (document.scanStatus !== 'CLEAN') {
      throw conflict(
        'DOCUMENT_NOT_AVAILABLE',
        'This image is waiting for its malware scan and cannot be shown yet.',
      );
    }
    const content = await this.storage.read({
      kind: document.kind,
      storageName: document.storageName,
    });
    return { document, content };
  }

  /** For a ticket the caller may read documents of; checked by the maintenance use case. */
  downloadForTicket(
    auth: AuthContext,
    ticket: { id: string; assetId: string },
    documentId: string,
    origin: RequestOrigin,
  ): Promise<{ document: AssetDocumentRecord; content: Buffer }> {
    return this.deliver(auth, ticket.assetId, documentId, origin, () =>
      this.documents.findForTicket(ticket.id, documentId),
    );
  }

  async remove(
    auth: AuthContext,
    assetId: string,
    documentId: string,
    origin: RequestOrigin,
  ): Promise<void> {
    await this.assetQueries.getById(auth, assetId, origin);
    await this.prisma.$transaction(async (transaction) => {
      const removed = await this.documents.markRemoved(
        transaction,
        assetId,
        documentId,
        auth.userId,
      );
      if (!removed) {
        throw notFound('Document not found');
      }
      await this.audit.record(transaction, {
        actorId: auth.userId,
        action: 'asset.document.remove',
        entityType: 'asset',
        entityId: assetId,
        outcome: 'SUCCESS',
        metadata: { documentId },
        origin,
      });
    });
  }

  private async store(
    auth: AuthContext,
    storedKind: AssetDocumentKind,
    checkedAs: DocumentKindCode,
    file: UploadedFile,
    origin: RequestOrigin,
    target: UploadTarget,
  ): Promise<AssetDocumentRecord> {
    const { contentType } = inspectFile(file.buffer, checkedAs);
    const verdict = await this.scanner.scan(file.buffer);
    const kind = storedKind.toLowerCase();
    if (verdict === 'infected') {
      await this.audit.record(this.prisma, {
        actorId: auth.userId,
        action: target.action,
        entityType: target.entityType,
        entityId: target.entityId,
        outcome: 'FAILURE',
        metadata: { reason: 'FILE_REJECTED' },
        origin,
      });
      throw new AppError(
        HttpStatus.UNPROCESSABLE_ENTITY,
        'FILE_REJECTED',
        'The file was rejected by the malware scan.',
      );
    }
    const stored = { kind: storedKind, storageName: randomUUID() };
    await this.storage.write(stored, file.buffer);
    try {
      return await this.prisma.$transaction(
        async (transaction) => {
          const current = await this.documents.countCurrent(transaction, target.assetId);
          if (current >= MAX_DOCUMENTS_PER_ASSET) {
            throw conflict(
              'TOO_MANY_DOCUMENTS',
              `An asset may hold at most ${String(MAX_DOCUMENTS_PER_ASSET)} documents.`,
            );
          }
          const document = await this.documents.create(transaction, {
            assetId: target.assetId,
            kind: storedKind,
            name: displayName(file.originalname),
            storageName: stored.storageName,
            contentType,
            sizeBytes: file.buffer.length,
            sha256: createHash('sha256').update(file.buffer).digest('hex'),
            scanStatus: verdict === 'clean' ? 'CLEAN' : 'QUARANTINED',
            uploadedById: auth.userId,
            ...(target.maintenanceRequestId === undefined
              ? {}
              : { maintenanceRequestId: target.maintenanceRequestId }),
          });
          // Kind, type and size only: file names can carry personal data.
          await this.audit.record(transaction, {
            actorId: auth.userId,
            action: target.action,
            entityType: target.entityType,
            entityId: target.entityId,
            outcome: 'SUCCESS',
            metadata: {
              documentId: document.id,
              ...(target.entityType === 'asset' ? {} : { assetId: target.assetId }),
              kind,
              contentType,
              sizeBytes: document.sizeBytes,
              scanStatus: verdict === 'clean' ? 'clean' : 'quarantined',
            },
            origin,
          });
          return document;
        },
        // Serializable, so two uploads cannot both take the 50th place.
        { isolationLevel: 'Serializable' },
      );
    } catch (error) {
      // No row means no file: a failed write must not leave bytes behind (T76).
      await this.storage.remove(stored);
      throw error;
    }
  }

  private async deliver(
    auth: AuthContext,
    assetId: string,
    documentId: string,
    origin: RequestOrigin,
    find: () => Promise<AssetDocumentRecord | null>,
  ): Promise<{ document: AssetDocumentRecord; content: Buffer }> {
    // Every attempt on a visible record is audited, and success only once the bytes are in hand
    // (CC-08). Out-of-scope callers were stopped before this, so nothing about them is recorded.
    const recordDownload = (outcome: 'SUCCESS' | 'FAILURE', reason?: string) =>
      this.audit.record(this.prisma, {
        actorId: auth.userId,
        action: 'asset.document.download',
        entityType: 'asset',
        entityId: assetId,
        outcome,
        metadata: reason === undefined ? { documentId } : { documentId, reason },
        origin,
      });
    const document = await find();
    if (document === null) {
      await recordDownload('FAILURE', 'DOCUMENT_NOT_FOUND');
      throw notFound('Document not found');
    }
    // Fail closed: only files a scanner has passed leave the system (T50, DOC-3).
    if (document.scanStatus !== 'CLEAN') {
      await recordDownload('FAILURE', 'DOCUMENT_NOT_AVAILABLE');
      throw conflict(
        'DOCUMENT_NOT_AVAILABLE',
        'This document is waiting for its malware scan and cannot be downloaded yet.',
      );
    }
    let content: Buffer;
    try {
      content = await this.storage.read({
        kind: document.kind,
        storageName: document.storageName,
      });
    } catch (error) {
      await recordDownload('FAILURE', 'FILE_UNREADABLE');
      throw error;
    }
    await recordDownload('SUCCESS');
    return { document, content };
  }
}
