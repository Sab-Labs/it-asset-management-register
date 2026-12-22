import { Injectable, Logger } from '@nestjs/common';
import { readCustomFieldDefinitions } from '../../asset-categories/custom-fields';
import { AuditService } from '../../audit/audit.service';
import { badRequest, conflict, notFound } from '../../common/app-error';
import type { AuthContext, RequestOrigin } from '../../common/app-request';
import { assertNotStale } from '../../common/master-data';
import type { PageResult } from '../../common/pagination';
import { PrismaService } from '../../database/prisma.service';
import type { DatabaseClient } from '../../database/prisma.service';
import { assertResidual, defaultResidual } from '../../depreciation/depreciation-rules';
import {
  assertNotRetired,
  assertWarrantyDates,
  canChangeStatus,
  formatAssetTag,
  fromDbCondition,
  fromDbStatus,
  toDbCondition,
  toDbStatus,
} from '../asset-rules';
import type { AssetConditionCode, AssetStatusCode } from '../asset-rules';
import { isAssetVisible, resolveAssetScope } from '../asset-scope';
import type { AssetScope } from '../asset-scope';
import { AssetRepository, holderOf } from '../asset.repository';
import type {
  AssetEditableData,
  AssetEventRecord,
  AssetListFilter,
  AssetRecord,
} from '../asset.repository';
import { readCustomValues, validateCustomValues } from '../custom-values';
import type { CustomValues } from '../custom-values';

const LABEL = 'asset';

/** The editable fields as the API receives them: dates as YYYY-MM-DD, cost as a string. */
export interface AssetInput {
  readonly name: string;
  readonly manufacturer: string | null;
  readonly model: string | null;
  readonly serialNumber: string | null;
  readonly description: string | null;
  readonly purchaseDate: string | null;
  readonly purchaseCost: string | null;
  readonly vendor: string | null;
  readonly invoiceNumber: string | null;
  readonly warrantyStartDate: string | null;
  readonly warrantyEndDate: string | null;
  readonly warrantyProvider: string | null;
  readonly warrantyReference: string | null;
  readonly amcDetails: string | null;
  readonly locationId: string | null;
  readonly departmentId: string | null;
  readonly condition: AssetConditionCode;
  readonly remarks: string | null;
  readonly customValues: unknown;
}

/** Field order used in audit metadata, so two identical changes always read the same. */
const EDITABLE_FIELDS = [
  'name',
  'manufacturer',
  'model',
  'serialNumber',
  'description',
  'purchaseDate',
  'purchaseCost',
  'vendor',
  'invoiceNumber',
  'warrantyStartDate',
  'warrantyEndDate',
  'warrantyProvider',
  'warrantyReference',
  'amcDetails',
  'locationId',
  'departmentId',
  'condition',
  'remarks',
  'customValues',
] as const;

type ComparableAsset = Record<(typeof EDITABLE_FIELDS)[number], string | null>;

function toDate(value: string | null): Date | null {
  return value === null ? null : new Date(`${value}T00:00:00.000Z`);
}

function dateOnly(value: Date | null): string | null {
  return value === null ? null : value.toISOString().slice(0, 10);
}

/** Two amounts are the same when they are equal to the cent: "20" and "20.00" match. */
function cents(value: string | null): string | null {
  return value === null ? null : Number(value).toFixed(2);
}

/** Key order does not make two sets of custom values different. */
function stableJson(values: CustomValues): string {
  return JSON.stringify(
    Object.fromEntries(Object.entries(values).sort(([a], [b]) => a.localeCompare(b))),
  );
}

function comparable(
  asset: Omit<ComparableAsset, 'customValues'> & { customValues: CustomValues },
): ComparableAsset {
  return { ...asset, customValues: stableJson(asset.customValues) };
}

function fromRecord(asset: AssetRecord): ComparableAsset {
  return comparable({
    name: asset.name,
    manufacturer: asset.manufacturer,
    model: asset.model,
    serialNumber: asset.serialNumber,
    description: asset.description,
    purchaseDate: dateOnly(asset.purchaseDate),
    purchaseCost: asset.purchaseCost === null ? null : asset.purchaseCost.toFixed(2),
    vendor: asset.vendor,
    invoiceNumber: asset.invoiceNumber,
    warrantyStartDate: dateOnly(asset.warrantyStartDate),
    warrantyEndDate: dateOnly(asset.warrantyEndDate),
    warrantyProvider: asset.warrantyProvider,
    warrantyReference: asset.warrantyReference,
    amcDetails: asset.amcDetails,
    locationId: asset.location?.id ?? null,
    departmentId: asset.departmentId,
    condition: fromDbCondition(asset.condition),
    remarks: asset.remarks,
    customValues: readCustomValues(asset.customValues),
  });
}

function fromInput(input: AssetInput, customValues: CustomValues): ComparableAsset {
  return comparable({ ...input, purchaseCost: cents(input.purchaseCost), customValues });
}

function toEditableData(input: AssetInput, customValues: CustomValues): AssetEditableData {
  return {
    name: input.name,
    manufacturer: input.manufacturer,
    model: input.model,
    serialNumber: input.serialNumber,
    description: input.description,
    purchaseDate: toDate(input.purchaseDate),
    purchaseCost: input.purchaseCost,
    vendor: input.vendor,
    invoiceNumber: input.invoiceNumber,
    warrantyStartDate: toDate(input.warrantyStartDate),
    warrantyEndDate: toDate(input.warrantyEndDate),
    warrantyProvider: input.warrantyProvider,
    warrantyReference: input.warrantyReference,
    amcDetails: input.amcDetails,
    locationId: input.locationId,
    departmentId: input.departmentId,
    condition: toDbCondition(input.condition),
    remarks: input.remarks,
    customValues,
  };
}

/** Someone who sees an asset only by holding it does not see its documents, photo included (ALC-4). */
function withVisiblePhoto(scope: AssetScope, asset: AssetRecord): AssetRecord {
  return scope.kind === 'own' ? { ...asset, documents: [] } : asset;
}

function staleUpdate(): never {
  throw conflict('STALE_UPDATE', `This ${LABEL} was changed by someone else. Reload and try again`);
}

@Injectable()
export class AssetQueriesUseCase {
  private readonly logger = new Logger(AssetQueriesUseCase.name);

  constructor(private readonly assets: AssetRepository) {}

  /** The scope is applied by the query, on top of whatever filters the caller sent. */
  async list(auth: AuthContext, filter: AssetListFilter): Promise<PageResult<AssetRecord>> {
    const scope = resolveAssetScope(auth);
    const { items, totalItems } = await this.assets.list(filter, scope);
    return { items: items.map((asset) => withVisiblePhoto(scope, asset)), totalItems };
  }

  /** Out-of-scope assets are reported as not found, and the attempt is logged (T59, T66). */
  async getById(auth: AuthContext, id: string, origin: RequestOrigin): Promise<AssetRecord> {
    const scope = resolveAssetScope(auth);
    const asset = await this.assets.findById(id);
    if (asset === null) {
      throw notFound('Asset not found');
    }
    if (!isAssetVisible(scope, { departmentId: asset.departmentId, holder: holderOf(asset) })) {
      this.logger.warn({
        event: 'authz.denied',
        traceId: origin.traceId,
        status: 404,
        code: 'NOT_FOUND',
        entityType: 'asset',
        entityId: id,
        actorId: auth.userId,
      });
      throw notFound('Asset not found');
    }
    return withVisiblePhoto(scope, asset);
  }

  async history(auth: AuthContext, id: string, origin: RequestOrigin): Promise<AssetEventRecord[]> {
    await this.getById(auth, id, origin);
    return this.assets.history(id);
  }
}

@Injectable()
export class ManageAssetUseCase {
  constructor(
    private readonly prisma: PrismaService,
    private readonly assets: AssetRepository,
    private readonly audit: AuditService,
  ) {}

  async create(
    auth: AuthContext,
    categoryId: string,
    input: AssetInput,
    origin: RequestOrigin,
  ): Promise<AssetRecord> {
    assertWarrantyDates(input.warrantyStartDate, input.warrantyEndDate);
    return this.prisma.$transaction(async (transaction) => {
      const category = await this.assets.findActiveCategory(transaction, categoryId);
      if (category === null) {
        throw badRequest('INVALID_CATEGORY', 'Choose an active asset category');
      }
      const customValues = validateCustomValues(category.definitions, input.customValues ?? {});
      await this.assertReferences(transaction, input.locationId, input.departmentId);
      await this.assertSerialFree(transaction, input.serialNumber);

      const prefix = await this.assets.tagPrefix(transaction);
      const sequence = await this.assets.nextTagSequence(transaction, category.id);
      const created = await this.assets.create(transaction, {
        ...toEditableData(input, customValues),
        assetTag: formatAssetTag(prefix, category.code, sequence),
        categoryId: category.id,
        createdById: auth.userId,
        usefulLifeYears: category.defaultUsefulLifeYears,
        residualValue: defaultResidual(input.purchaseCost ?? null, category.defaultResidualPercent),
      });
      await this.assets.addEvent(transaction, {
        assetId: created.id,
        fromStatus: null,
        toStatus: created.status,
        reason: null,
        actorId: auth.userId,
      });
      await this.audit.record(transaction, {
        actorId: auth.userId,
        action: 'asset.create',
        entityType: 'asset',
        entityId: created.id,
        outcome: 'SUCCESS',
        metadata: { assetTag: created.assetTag },
        origin,
      });
      return created;
    });
  }

  async update(
    auth: AuthContext,
    id: string,
    input: AssetInput,
    expectedUpdatedAt: string,
    origin: RequestOrigin,
  ): Promise<AssetRecord> {
    assertWarrantyDates(input.warrantyStartDate, input.warrantyEndDate);
    return this.prisma.$transaction(async (transaction) => {
      const current = await this.load(transaction, id);
      assertNotRetired(current.status);
      assertNotStale(current, expectedUpdatedAt, LABEL);
      const definitions = readCustomFieldDefinitions(current.category.customFieldDefinitions);
      const customValues = validateCustomValues(definitions, input.customValues);
      // References are checked only when they change, so a later deactivated location does not
      // block unrelated edits.
      await this.assertReferences(
        transaction,
        input.locationId === (current.location?.id ?? null) ? null : input.locationId,
        input.departmentId === current.departmentId ? null : input.departmentId,
      );
      await this.assertSerialFree(transaction, input.serialNumber, id);

      // DPR-2: the cost may not drop below the residual value already set.
      assertResidual(
        current.residualValue === null ? null : current.residualValue.toFixed(2),
        input.purchaseCost ?? null,
      );

      const before = fromRecord(current);
      const after = fromInput(input, customValues);
      const changedFields = EDITABLE_FIELDS.filter((field) => before[field] !== after[field]);
      if (changedFields.length === 0) {
        return current;
      }
      const updated = await this.assets.update(
        transaction,
        id,
        toEditableData(input, customValues),
        current.updatedAt,
      );
      if (updated === null) {
        staleUpdate();
      }
      await this.audit.record(transaction, {
        actorId: auth.userId,
        action: 'asset.update',
        entityType: 'asset',
        entityId: id,
        outcome: 'SUCCESS',
        // Field names only: costs, serials and invoice numbers stay out of the audit log.
        metadata: { changedFields: [...changedFields] },
        origin,
      });
      return updated;
    });
  }

  async changeStatus(
    auth: AuthContext,
    id: string,
    status: AssetStatusCode,
    reason: string,
    expectedUpdatedAt: string,
    origin: RequestOrigin,
  ): Promise<AssetRecord> {
    return this.prisma.$transaction(async (transaction) => {
      const current = await this.load(transaction, id);
      assertNotStale(current, expectedUpdatedAt, LABEL);
      const from = fromDbStatus(current.status);
      if (!canChangeStatus(from, status)) {
        throw conflict(
          'INVALID_STATUS_TRANSITION',
          `An asset cannot be changed from ${from} to ${status} here`,
        );
      }
      const updated = await this.assets.setStatus(
        transaction,
        id,
        toDbStatus(status),
        current.updatedAt,
      );
      if (updated === null) {
        staleUpdate();
      }
      await this.assets.addEvent(transaction, {
        assetId: id,
        fromStatus: current.status,
        toStatus: updated.status,
        reason,
        actorId: auth.userId,
      });
      await this.audit.record(transaction, {
        actorId: auth.userId,
        action: 'asset.status',
        entityType: 'asset',
        entityId: id,
        outcome: 'SUCCESS',
        metadata: { fromStatus: from, toStatus: status },
        origin,
      });
      return updated;
    });
  }

  private async load(database: DatabaseClient, id: string): Promise<AssetRecord> {
    const asset = await this.assets.findById(id, database);
    if (asset === null) {
      throw notFound('Asset not found');
    }
    return asset;
  }

  private async assertReferences(
    database: DatabaseClient,
    locationId: string | null,
    departmentId: string | null,
  ): Promise<void> {
    if (locationId !== null && !(await this.assets.isActiveLocation(database, locationId))) {
      throw badRequest('INVALID_LOCATION', 'Choose an active location');
    }
    if (departmentId !== null && !(await this.assets.isActiveDepartment(database, departmentId))) {
      throw badRequest('INVALID_DEPARTMENT', 'Choose an active department');
    }
  }

  private async assertSerialFree(
    database: DatabaseClient,
    serialNumber: string | null,
    exceptAssetId?: string,
  ): Promise<void> {
    if (
      serialNumber !== null &&
      (await this.assets.isSerialTaken(database, serialNumber, exceptAssetId))
    ) {
      throw conflict('SERIAL_TAKEN', 'Another asset already has this serial number');
    }
  }
}
