import { Injectable } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import type { DatabaseClient } from '../database/prisma.service';
import type { Prisma } from '../generated/prisma/client';

const DEPRECIATION_SELECT = {
  id: true,
  status: true,
  purchaseCost: true,
  purchaseDate: true,
  usefulLifeYears: true,
  residualValue: true,
  updatedAt: true,
  retirement: { select: { retirementDate: true } },
} satisfies Prisma.AssetSelect;

export type DepreciationAsset = Prisma.AssetGetPayload<{ select: typeof DEPRECIATION_SELECT }>;

export interface DepreciationSettings {
  readonly usefulLifeYears: number | null;
  readonly residualValue: string | null;
}

@Injectable()
export class DepreciationRepository {
  constructor(private readonly prisma: PrismaService) {}

  findAsset(id: string, database: DatabaseClient = this.prisma): Promise<DepreciationAsset | null> {
    return database.asset.findUnique({ where: { id }, select: DEPRECIATION_SELECT });
  }

  async timeZone(database: DatabaseClient = this.prisma): Promise<string> {
    const settings = await database.organizationSettings.findFirstOrThrow({
      select: { timeZone: true },
    });
    return settings.timeZone;
  }

  /** Writes only if the row still carries the copy the caller saw and is not retired. */
  async updateSettings(
    database: DatabaseClient,
    id: string,
    settings: DepreciationSettings,
    expectedUpdatedAt: Date,
  ): Promise<DepreciationAsset | null> {
    const { count } = await database.asset.updateMany({
      where: { id, updatedAt: expectedUpdatedAt, status: { not: 'RETIRED' } },
      data: settings,
    });
    return count === 0 ? null : this.findAsset(id, database);
  }
}
