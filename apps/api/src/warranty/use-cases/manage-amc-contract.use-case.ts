import { Injectable } from '@nestjs/common';
import { conflict, notFound } from '../../common/app-error';
import type { AuthContext, RequestOrigin } from '../../common/app-request';
import { staleUnlessWritten } from '../../common/master-data';
import { assertNotRetired } from '../../assets/asset-rules';
import { AuditService } from '../../audit/audit.service';
import { PrismaService } from '../../database/prisma.service';
import type { DatabaseClient } from '../../database/prisma.service';
import { WarrantyRepository } from '../warranty.repository';
import type { ContractData, ContractRecord } from '../warranty.repository';
import { assertContractDates, rangesOverlap } from '../warranty-rules';

export interface ContractInput {
  readonly vendor: string;
  readonly contractReference: string;
  readonly startDate: string;
  readonly endDate: string;
  readonly cost: string | null;
  readonly notes: string | null;
}

const SERIALIZABLE = { isolationLevel: 'Serializable' } as const;

function toData(input: ContractInput): ContractData {
  return {
    vendor: input.vendor,
    contractReference: input.contractReference,
    startDate: new Date(`${input.startDate}T00:00:00Z`),
    endDate: new Date(`${input.endDate}T00:00:00Z`),
    cost: input.cost,
    notes: input.notes,
  };
}

const dateOf = (value: Date): string => value.toISOString().slice(0, 10);

/**
 * Records AMC contracts (WAR-1). Contracts are never deleted, and one asset's contracts never
 * overlap: the check runs in a serializable transaction, so two racing writes cannot both pass.
 */
@Injectable()
export class ManageAmcContractUseCase {
  constructor(
    private readonly prisma: PrismaService,
    private readonly warranty: WarrantyRepository,
    private readonly audit: AuditService,
  ) {}

  async create(
    auth: AuthContext,
    assetId: string,
    input: ContractInput,
    origin: RequestOrigin,
  ): Promise<ContractRecord> {
    assertContractDates(input.startDate, input.endDate);
    return this.prisma.$transaction(async (transaction) => {
      const asset = await this.warranty.findAsset(assetId, transaction);
      if (asset === null) {
        throw notFound('Asset not found');
      }
      assertNotRetired(asset.status);
      await this.assertNoOverlap(transaction, assetId, input, undefined);
      const created = await this.warranty.createContract(
        transaction,
        assetId,
        toData(input),
        auth.userId,
      );
      await this.record(transaction, auth, 'amc.create', created, origin);
      return created;
    }, SERIALIZABLE);
  }

  async update(
    auth: AuthContext,
    assetId: string,
    contractId: string,
    input: ContractInput,
    expectedUpdatedAt: Date,
    origin: RequestOrigin,
  ): Promise<ContractRecord> {
    assertContractDates(input.startDate, input.endDate);
    return this.prisma.$transaction(async (transaction) => {
      if ((await this.warranty.findContract(transaction, assetId, contractId)) === null) {
        throw notFound('Contract not found');
      }
      // The contract belongs to the asset, so the asset exists.
      assertNotRetired(await this.warranty.assetStatus(transaction, assetId));
      await this.assertNoOverlap(transaction, assetId, input, contractId);
      const updated = staleUnlessWritten(
        await this.warranty.updateContract(
          transaction,
          contractId,
          toData(input),
          expectedUpdatedAt,
        ),
        'contract',
      );
      await this.record(transaction, auth, 'amc.update', updated, origin);
      return updated;
    }, SERIALIZABLE);
  }

  private async assertNoOverlap(
    database: DatabaseClient,
    assetId: string,
    input: ContractInput,
    ignoreId: string | undefined,
  ): Promise<void> {
    const others = await this.warranty.contractsOf(assetId, database);
    const clash = others.some(
      (other) =>
        other.id !== ignoreId &&
        rangesOverlap(input, {
          startDate: dateOf(other.startDate),
          endDate: dateOf(other.endDate),
        }),
    );
    if (clash) {
      throw conflict('AMC_OVERLAP', 'This contract overlaps another contract for the same asset');
    }
  }

  /** Ids and dates only: notes and cost stay out of the audit log (T102). */
  private record(
    database: DatabaseClient,
    auth: AuthContext,
    action: 'amc.create' | 'amc.update',
    contract: ContractRecord,
    origin: RequestOrigin,
  ): Promise<void> {
    return this.audit.record(database, {
      actorId: auth.userId,
      action,
      entityType: 'asset',
      entityId: contract.assetId,
      outcome: 'SUCCESS',
      metadata: {
        contractId: contract.id,
        startDate: dateOf(contract.startDate),
        endDate: dateOf(contract.endDate),
      },
      origin,
    });
  }
}
