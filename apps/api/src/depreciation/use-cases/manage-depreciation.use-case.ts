import { Injectable } from '@nestjs/common';
import { todayInTimeZone } from '../../assignments/assignment-rules';
import { assertNotRetired } from '../../assets/asset-rules';
import { AssetQueriesUseCase } from '../../assets/use-cases/manage-asset.use-case';
import { AuditService } from '../../audit/audit.service';
import { notFound } from '../../common/app-error';
import type { AuthContext, RequestOrigin } from '../../common/app-request';
import { assertNotStale, staleUnlessWritten } from '../../common/master-data';
import { PrismaService } from '../../database/prisma.service';
import { asOfDate, assertResidual, calculateDepreciation } from '../depreciation-rules';
import { DepreciationRepository } from '../depreciation.repository';
import type { DepreciationAsset, DepreciationSettings } from '../depreciation.repository';
import type { DepreciationView } from '../dto/depreciation.dto';

const SERIALIZABLE = { isolationLevel: 'Serializable' } as const;
const LABEL = 'asset';
/** Field names in audit order; values never reach the audit log (T124). */
const SETTING_FIELDS = ['usefulLifeYears', 'residualValue'] as const;

function money(value: { toFixed(digits: number): string } | null): string | null {
  return value === null ? null : value.toFixed(2);
}

function dateOnly(value: Date | null): string | null {
  return value === null ? null : value.toISOString().slice(0, 10);
}

function settingsOf(asset: DepreciationAsset): DepreciationSettings {
  return { usefulLifeYears: asset.usefulLifeYears, residualValue: money(asset.residualValue) };
}

/** Normalises '150' and '150.00' so an unchanged value is not reported as changed. */
function sameMoney(left: string | null, right: string | null): boolean {
  return left === right || (left !== null && right !== null && Number(left) === Number(right));
}

@Injectable()
export class ManageDepreciationUseCase {
  constructor(
    private readonly prisma: PrismaService,
    private readonly depreciation: DepreciationRepository,
    private readonly assets: AssetQueriesUseCase,
    private readonly audit: AuditService,
  ) {}

  /** Figures are calculated on read (DEP-1); nothing derived is stored. */
  async get(auth: AuthContext, assetId: string, origin: RequestOrigin): Promise<DepreciationView> {
    await this.assets.getById(auth, assetId, origin);
    const asset = await this.depreciation.findAsset(assetId);
    if (asset === null) {
      throw notFound('Asset not found');
    }
    const today = todayInTimeZone(await this.depreciation.timeZone(), new Date());
    return this.view(asset, today);
  }

  async update(
    auth: AuthContext,
    assetId: string,
    settings: DepreciationSettings,
    expectedUpdatedAt: string,
    origin: RequestOrigin,
  ): Promise<DepreciationView> {
    await this.assets.getById(auth, assetId, origin);
    return this.prisma.$transaction(async (transaction) => {
      const current = await this.depreciation.findAsset(assetId, transaction);
      if (current === null) {
        throw notFound('Asset not found');
      }
      assertNotRetired(current.status);
      assertNotStale(current, expectedUpdatedAt, LABEL);
      assertResidual(settings.residualValue, money(current.purchaseCost));
      const today = todayInTimeZone(await this.depreciation.timeZone(transaction), new Date());

      const before = settingsOf(current);
      const changedFields = SETTING_FIELDS.filter((field) =>
        field === 'residualValue'
          ? !sameMoney(before.residualValue, settings.residualValue)
          : before.usefulLifeYears !== settings.usefulLifeYears,
      );
      if (changedFields.length === 0) {
        return this.view(current, today);
      }
      const updated = staleUnlessWritten(
        await this.depreciation.updateSettings(transaction, assetId, settings, current.updatedAt),
        LABEL,
      );
      await this.audit.record(transaction, {
        actorId: auth.userId,
        action: 'asset.depreciation',
        entityType: 'asset',
        entityId: assetId,
        outcome: 'SUCCESS',
        metadata: { changedFields: [...changedFields] },
        origin,
      });
      return this.view(updated, today);
    }, SERIALIZABLE);
  }

  private view(asset: DepreciationAsset, today: string): DepreciationView {
    const settings = settingsOf(asset);
    return {
      assetId: asset.id,
      ...settings,
      updatedAt: asset.updatedAt,
      result: calculateDepreciation({
        purchaseCost: money(asset.purchaseCost),
        purchaseDate: dateOnly(asset.purchaseDate),
        usefulLifeYears: settings.usefulLifeYears,
        residualValue: settings.residualValue,
        asOf: asOfDate(today, dateOnly(asset.retirement?.retirementDate ?? null)),
      }),
    };
  }
}
