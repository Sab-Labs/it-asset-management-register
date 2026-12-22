import { Injectable } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import type { DatabaseClient } from '../database/prisma.service';
import type { Prisma } from '../generated/prisma/client';

const LOGO_SELECT = {
  id: true,
  contentType: true,
  sizeBytes: true,
  sha256: true,
  uploadedAt: true,
} satisfies Prisma.OrganizationLogoSelect;

/** A logo's description, without its bytes. */
export interface LogoRecord {
  readonly id: string;
  readonly contentType: string;
  readonly sizeBytes: number;
  readonly sha256: string;
  readonly uploadedAt: Date;
}

export interface LogoContent extends LogoRecord {
  readonly content: Uint8Array;
}

export interface NewLogo {
  readonly content: Buffer;
  readonly contentType: string;
  readonly sizeBytes: number;
  readonly sha256: string;
  readonly uploadedById: string;
}

/** The current logo is the one row not yet removed; the migration allows at most one. */
const CURRENT = { removedAt: null } satisfies Prisma.OrganizationLogoWhereInput;

@Injectable()
export class OrganizationLogoRepository {
  constructor(private readonly prisma: PrismaService) {}

  findCurrent(database: DatabaseClient = this.prisma): Promise<LogoRecord | null> {
    return database.organizationLogo.findFirst({ where: CURRENT, select: LOGO_SELECT });
  }

  findCurrentContent(): Promise<LogoContent | null> {
    return this.prisma.organizationLogo.findFirst({
      where: CURRENT,
      select: { ...LOGO_SELECT, content: true },
    });
  }

  create(database: DatabaseClient, data: NewLogo): Promise<LogoRecord> {
    return database.organizationLogo.create({
      data: { ...data, content: new Uint8Array(data.content) },
      select: LOGO_SELECT,
    });
  }

  /** Marks a logo removed, keeping its row. False when it was no longer current. */
  async markRemoved(database: DatabaseClient, id: string, removedById: string): Promise<boolean> {
    const { count } = await database.organizationLogo.updateMany({
      where: { id, ...CURRENT },
      data: { removedAt: new Date(), removedById },
    });
    return count === 1;
  }
}
