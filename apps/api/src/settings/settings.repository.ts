import { Injectable } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import type { DatabaseClient } from '../database/prisma.service';
import type { Prisma } from '../generated/prisma/client';
import type { SettingsValues } from './settings-rules';

/** The one settings row always has this id; a CHECK constraint enforces it. */
const SETTINGS_ID = 1;

const SETTINGS_SELECT = {
  name: true,
  currency: true,
  timeZone: true,
  assetTagPrefix: true,
  allocationApprovalEnabled: true,
  warrantyReminderDays: true,
  updatedAt: true,
} satisfies Prisma.OrganizationSettingsSelect;

export type SettingsRecord = SettingsValues & { readonly updatedAt: Date };

@Injectable()
export class SettingsRepository {
  constructor(private readonly prisma: PrismaService) {}

  find(database: DatabaseClient = this.prisma): Promise<SettingsRecord | null> {
    return database.organizationSettings.findUnique({
      where: { id: SETTINGS_ID },
      select: SETTINGS_SELECT,
    });
  }

  /**
   * Writes only if the row still carries the timestamp the caller read, so of two edits made
   * from the same copy exactly one wins. Returns null when the row had moved on.
   */
  async update(
    database: DatabaseClient,
    data: SettingsValues,
    expectedUpdatedAt: Date,
  ): Promise<SettingsRecord | null> {
    const { count } = await database.organizationSettings.updateMany({
      where: { id: SETTINGS_ID, updatedAt: expectedUpdatedAt },
      data: { ...data, warrantyReminderDays: [...data.warrantyReminderDays] },
    });
    return count === 0 ? null : this.find(database);
  }

  /** T64: once any asset has a cost, the organization currency gives those numbers meaning. */
  async anyAssetHasCost(database: DatabaseClient): Promise<boolean> {
    return (await database.asset.count({ where: { purchaseCost: { not: null } } })) > 0;
  }
}
