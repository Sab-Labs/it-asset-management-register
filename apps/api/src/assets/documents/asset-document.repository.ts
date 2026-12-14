import { Injectable } from '@nestjs/common';
import type { Prisma } from '../../generated/prisma/client';
import type { AssetDocumentKind, DocumentScanStatus } from '../../generated/prisma/enums';
import { PrismaService } from '../../database/prisma.service';
import type { DatabaseClient } from '../../database/prisma.service';

const DOCUMENT_SELECT = {
  id: true,
  assetId: true,
  kind: true,
  name: true,
  storageName: true,
  contentType: true,
  sizeBytes: true,
  scanStatus: true,
  uploadedAt: true,
  uploadedBy: { select: { email: true } },
} satisfies Prisma.AssetDocumentSelect;

export type AssetDocumentRecord = Prisma.AssetDocumentGetPayload<{
  select: typeof DOCUMENT_SELECT;
}>;

export interface NewAssetDocument {
  readonly assetId: string;
  readonly kind: AssetDocumentKind;
  readonly name: string;
  readonly storageName: string;
  readonly contentType: string;
  readonly sizeBytes: number;
  readonly sha256: string;
  readonly scanStatus: DocumentScanStatus;
  readonly uploadedById: string;
  readonly maintenanceRequestId?: string;
}

/** The only code that reads or writes asset documents in the database. */
@Injectable()
export class AssetDocumentRepository {
  constructor(private readonly prisma: PrismaService) {}

  countCurrent(database: DatabaseClient, assetId: string): Promise<number> {
    return database.assetDocument.count({ where: { assetId, removedAt: null } });
  }

  create(database: DatabaseClient, data: NewAssetDocument): Promise<AssetDocumentRecord> {
    return database.assetDocument.create({ data, select: DOCUMENT_SELECT });
  }

  /** `includeTickets` false hides service reports and invoices of maintenance tickets (MNT-6). */
  listCurrent(assetId: string, includeTickets: boolean): Promise<AssetDocumentRecord[]> {
    return this.prisma.assetDocument.findMany({
      where: {
        assetId,
        removedAt: null,
        ...(includeTickets ? {} : { maintenanceRequestId: null }),
      },
      select: DOCUMENT_SELECT,
      orderBy: [{ uploadedAt: 'desc' }, { id: 'desc' }],
    });
  }

  /** A current document of this asset only: an id from another asset is not found (T75). */
  findCurrent(
    assetId: string,
    documentId: string,
    includeTickets: boolean,
  ): Promise<AssetDocumentRecord | null> {
    return this.prisma.assetDocument.findFirst({
      where: {
        id: documentId,
        assetId,
        removedAt: null,
        ...(includeTickets ? {} : { maintenanceRequestId: null }),
      },
      select: DOCUMENT_SELECT,
    });
  }

  listForTicket(maintenanceRequestId: string): Promise<AssetDocumentRecord[]> {
    return this.prisma.assetDocument.findMany({
      where: { maintenanceRequestId, removedAt: null },
      select: DOCUMENT_SELECT,
      orderBy: [{ uploadedAt: 'desc' }, { id: 'desc' }],
    });
  }

  findForTicket(
    maintenanceRequestId: string,
    documentId: string,
  ): Promise<AssetDocumentRecord | null> {
    return this.prisma.assetDocument.findFirst({
      where: { id: documentId, maintenanceRequestId, removedAt: null },
      select: DOCUMENT_SELECT,
    });
  }

  /** Soft removal (DOC-4); false when someone removed it first. */
  async markRemoved(
    database: DatabaseClient,
    assetId: string,
    documentId: string,
    removedById: string,
  ): Promise<boolean> {
    const result = await database.assetDocument.updateMany({
      where: { id: documentId, assetId, removedAt: null },
      data: { removedAt: new Date(), removedById },
    });
    return result.count === 1;
  }
}
