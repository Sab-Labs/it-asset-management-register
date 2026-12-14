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
import { DocumentStorage } from './document-storage';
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

@Injectable()
export class ManageDocumentsUseCase {
  constructor(
    private readonly prisma: PrismaService,
    private readonly documents: AssetDocumentRepository,
    private readonly assetQueries: AssetQueriesUseCase,
    private readonly storage: DocumentStorage,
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
    const { contentType } = inspectFile(file.buffer, kind);
    const verdict = await this.scanner.scan(file.buffer);
    if (verdict === 'infected') {
      await this.audit.record(this.prisma, {
        actorId: auth.userId,
        action: 'asset.document.upload',
        entityType: 'asset',
        entityId: assetId,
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
    const storageName = randomUUID();
    await this.storage.write(storageName, file.buffer);
    try {
      return await this.prisma.$transaction(
        async (transaction) => {
          const current = await this.documents.countCurrent(transaction, assetId);
          if (current >= MAX_DOCUMENTS_PER_ASSET) {
            throw conflict(
              'TOO_MANY_DOCUMENTS',
              `An asset may hold at most ${String(MAX_DOCUMENTS_PER_ASSET)} documents.`,
            );
          }
          const document = await this.documents.create(transaction, {
            assetId,
            kind: KINDS[kind],
            name: displayName(file.originalname),
            storageName,
            contentType,
            sizeBytes: file.buffer.length,
            sha256: createHash('sha256').update(file.buffer).digest('hex'),
            scanStatus: verdict === 'clean' ? 'CLEAN' : 'QUARANTINED',
            uploadedById: auth.userId,
          });
          // Kind, type and size only: file names can carry personal data.
          await this.audit.record(transaction, {
            actorId: auth.userId,
            action: 'asset.document.upload',
            entityType: 'asset',
            entityId: assetId,
            outcome: 'SUCCESS',
            metadata: {
              documentId: document.id,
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
      await this.storage.remove(storageName);
      throw error;
    }
  }

  async list(
    auth: AuthContext,
    assetId: string,
    origin: RequestOrigin,
  ): Promise<AssetDocumentRecord[]> {
    await this.assetQueries.getById(auth, assetId, origin);
    return this.documents.listCurrent(assetId);
  }

  async download(
    auth: AuthContext,
    assetId: string,
    documentId: string,
    origin: RequestOrigin,
  ): Promise<{ document: AssetDocumentRecord; content: Buffer }> {
    await this.assetQueries.getById(auth, assetId, origin);
    // Every attempt on a visible asset is audited, and success only once the bytes are in hand
    // (CC-08). Out-of-scope assets stop at getById, so nothing about them is recorded here.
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
    const document = await this.documents.findCurrent(assetId, documentId);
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
      content = await this.storage.read(document.storageName);
    } catch (error) {
      await recordDownload('FAILURE', 'FILE_UNREADABLE');
      throw error;
    }
    await recordDownload('SUCCESS');
    return { document, content };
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
}
