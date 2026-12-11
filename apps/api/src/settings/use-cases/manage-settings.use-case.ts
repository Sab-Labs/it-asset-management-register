import { Injectable } from '@nestjs/common';
import { AuditService } from '../../audit/audit.service';
import { badRequest, conflict } from '../../common/app-error';
import type { AuthContext, RequestOrigin } from '../../common/app-request';
import { assertNotStale } from '../../common/master-data';
import { PrismaService } from '../../database/prisma.service';
import type { DatabaseClient } from '../../database/prisma.service';
import {
  changedFields,
  isKnownCurrency,
  isKnownTimeZone,
  normalizeReminderDays,
} from '../settings-rules';
import type { SettingsValues } from '../settings-rules';
import { SettingsRepository } from '../settings.repository';
import type { SettingsRecord } from '../settings.repository';

const LABEL = 'organization settings';

/** The migration creates the row and the seed restores it, so its absence is a server fault. */
async function requireSettings(
  repository: SettingsRepository,
  database?: DatabaseClient,
): Promise<SettingsRecord> {
  const settings = await repository.find(database);
  if (settings === null) {
    throw new Error('Organization settings row is missing');
  }
  return settings;
}

@Injectable()
export class SettingsQueriesUseCase {
  constructor(private readonly settings: SettingsRepository) {}

  get(): Promise<SettingsRecord> {
    return requireSettings(this.settings);
  }
}

@Injectable()
export class UpdateSettingsUseCase {
  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsRepository,
    private readonly audit: AuditService,
  ) {}

  async execute(
    auth: AuthContext,
    values: SettingsValues,
    expectedUpdatedAt: string,
    origin: RequestOrigin,
  ): Promise<SettingsRecord> {
    // Validated before any database work, so a bad request never opens a transaction.
    if (!isKnownCurrency(values.currency)) {
      throw badRequest('INVALID_CURRENCY', 'Choose a currency from the ISO 4217 list.');
    }
    if (!isKnownTimeZone(values.timeZone)) {
      throw badRequest('INVALID_TIME_ZONE', 'Choose a time zone from the IANA list.');
    }
    const next: SettingsValues = {
      ...values,
      warrantyReminderDays: normalizeReminderDays(values.warrantyReminderDays),
    };

    return this.prisma.$transaction(async (transaction) => {
      const current = await requireSettings(this.settings, transaction);
      assertNotStale(current, expectedUpdatedAt, LABEL);
      const fields = changedFields(current, next);
      if (fields.length === 0) {
        // Saving an unchanged form is not a change: nothing is written or audited.
        return current;
      }
      if (fields.includes('currency') && (await this.settings.anyAssetHasCost(transaction))) {
        // Recorded costs were entered in the current currency; changing it would relabel them.
        throw conflict(
          'CURRENCY_IN_USE',
          'The currency cannot change once assets have purchase costs recorded in it',
        );
      }
      const updated = await this.settings.update(transaction, next, current.updatedAt);
      if (updated === null) {
        // Another edit committed between the read above and this write.
        throw conflict(
          'STALE_UPDATE',
          `These ${LABEL} were changed by someone else. Reload and try again`,
        );
      }
      await this.audit.record(transaction, {
        actorId: auth.userId,
        action: 'settings.update',
        entityType: 'organization_settings',
        entityId: '1',
        outcome: 'SUCCESS',
        // Field names only: the values are not needed to trace who changed what.
        metadata: { changedFields: fields },
        origin,
      });
      return updated;
    });
  }
}
