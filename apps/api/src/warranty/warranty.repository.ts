import { Injectable } from '@nestjs/common';
import type { DatabaseClient } from '../database/prisma.service';
import { PrismaService } from '../database/prisma.service';
import { Prisma } from '../generated/prisma/client';
import type { AssetStatus } from '../generated/prisma/enums';

const CONTRACT_SELECT = {
  id: true,
  assetId: true,
  vendor: true,
  contractReference: true,
  startDate: true,
  endDate: true,
  cost: true,
  notes: true,
  createdAt: true,
  updatedAt: true,
  createdBy: { select: { email: true } },
} as const;

export type ContractRecord = Prisma.AssetAmcContractGetPayload<{ select: typeof CONTRACT_SELECT }>;

export interface ContractData {
  readonly vendor: string;
  readonly contractReference: string;
  readonly startDate: Date;
  readonly endDate: Date;
  readonly cost: string | null;
  readonly notes: string | null;
}

export interface AssetWarrantyRecord {
  readonly id: string;
  readonly status: AssetStatus;
  readonly warrantyProvider: string | null;
  readonly warrantyReference: string | null;
  readonly warrantyStartDate: Date | null;
  readonly warrantyEndDate: Date | null;
}

export interface EndWindow {
  readonly from?: Date;
  readonly to: Date;
  /** Soonest first for what is coming up, most recent first for what has passed. */
  readonly order: 'asc' | 'desc';
}

export interface WarrantyEndingRecord {
  readonly id: string;
  readonly assetTag: string;
  readonly name: string;
  readonly warrantyProvider: string | null;
  readonly warrantyReference: string | null;
  readonly warrantyEndDate: Date;
}

export interface ContractEndingRecord {
  readonly id: string;
  readonly assetId: string;
  readonly assetTag: string;
  readonly assetName: string;
  readonly vendor: string;
  readonly contractReference: string;
  readonly startDate: Date;
  readonly endDate: Date;
}

@Injectable()
export class WarrantyRepository {
  constructor(private readonly prisma: PrismaService) {}

  findAsset(
    assetId: string,
    database: DatabaseClient = this.prisma,
  ): Promise<AssetWarrantyRecord | null> {
    return database.asset.findUnique({
      where: { id: assetId },
      select: {
        id: true,
        status: true,
        warrantyProvider: true,
        warrantyReference: true,
        warrantyStartDate: true,
        warrantyEndDate: true,
      },
    });
  }

  settings(
    database: DatabaseClient = this.prisma,
  ): Promise<{ timeZone: string; warrantyReminderDays: number[] }> {
    return database.organizationSettings.findFirstOrThrow({
      select: { timeZone: true, warrantyReminderDays: true },
    });
  }

  contractsOf(assetId: string, database: DatabaseClient = this.prisma): Promise<ContractRecord[]> {
    return database.assetAmcContract.findMany({
      where: { assetId },
      orderBy: [{ endDate: 'desc' }, { createdAt: 'desc' }],
      select: CONTRACT_SELECT,
    });
  }

  async assetStatus(database: DatabaseClient, assetId: string): Promise<AssetStatus> {
    const asset = await database.asset.findUniqueOrThrow({
      where: { id: assetId },
      select: { status: true },
    });
    return asset.status;
  }

  findContract(
    database: DatabaseClient,
    assetId: string,
    contractId: string,
  ): Promise<ContractRecord | null> {
    return database.assetAmcContract.findFirst({
      where: { id: contractId, assetId },
      select: CONTRACT_SELECT,
    });
  }

  createContract(
    database: DatabaseClient,
    assetId: string,
    data: ContractData,
    createdById: string,
  ): Promise<ContractRecord> {
    return database.assetAmcContract.create({
      data: { ...data, assetId, createdById },
      select: CONTRACT_SELECT,
    });
  }

  /** Writes only if the contract still carries the version the caller read (CC-02 pattern). */
  async updateContract(
    database: DatabaseClient,
    contractId: string,
    data: ContractData,
    expectedUpdatedAt: Date,
  ): Promise<ContractRecord | null> {
    const { count } = await database.assetAmcContract.updateMany({
      where: { id: contractId, updatedAt: expectedUpdatedAt },
      data,
    });
    return count === 0
      ? null
      : database.assetAmcContract.findUnique({
          where: { id: contractId },
          select: CONTRACT_SELECT,
        });
  }

  async warrantiesEnding(
    window: EndWindow,
    skip: number,
    take: number,
  ): Promise<{ items: WarrantyEndingRecord[]; totalItems: number }> {
    const where: Prisma.AssetWhereInput = {
      warrantyEndDate: {
        ...(window.from === undefined ? {} : { gte: window.from }),
        lte: window.to,
      },
    };
    const [rows, totalItems] = await Promise.all([
      this.prisma.asset.findMany({
        where,
        orderBy: [{ warrantyEndDate: window.order }, { assetTag: 'asc' }],
        skip,
        take,
        select: {
          id: true,
          assetTag: true,
          name: true,
          warrantyProvider: true,
          warrantyReference: true,
          warrantyEndDate: true,
        },
      }),
      this.prisma.asset.count({ where }),
    ]);
    const items = rows.flatMap((row) =>
      row.warrantyEndDate === null ? [] : [{ ...row, warrantyEndDate: row.warrantyEndDate }],
    );
    return { items, totalItems };
  }

  /** Each asset's latest contract (latest end date), when that end falls in the window. */
  async latestContractsEnding(
    window: EndWindow,
    skip: number,
    take: number,
  ): Promise<{ items: ContractEndingRecord[]; totalItems: number }> {
    const latest = Prisma.sql`
      SELECT DISTINCT ON (c.asset_id) c.id, c.asset_id, c.vendor, c.contract_reference,
             c.start_date, c.end_date
      FROM asset_amc_contracts c
      ORDER BY c.asset_id, c.end_date DESC, c.created_at DESC`;
    const inWindow = Prisma.sql`latest.end_date <= ${window.to}::date
      AND (${window.from ?? null}::date IS NULL OR latest.end_date >= ${window.from ?? null}::date)`;
    const order = window.order === 'asc' ? Prisma.sql`ASC` : Prisma.sql`DESC`;
    const [rows, counted] = await Promise.all([
      this.prisma.$queryRaw<
        {
          id: string;
          asset_id: string;
          asset_tag: string;
          asset_name: string;
          vendor: string;
          contract_reference: string;
          start_date: Date;
          end_date: Date;
        }[]
      >`WITH latest AS (${latest})
        SELECT latest.*, a.asset_tag, a.name AS asset_name
        FROM latest JOIN assets a ON a.id = latest.asset_id
        WHERE ${inWindow}
        ORDER BY latest.end_date ${order}, a.asset_tag ASC
        LIMIT ${take} OFFSET ${skip}`,
      this.prisma.$queryRaw<{ total: bigint }[]>`WITH latest AS (${latest})
        SELECT count(*) AS total FROM latest WHERE ${inWindow}`,
    ]);
    return {
      items: rows.map((row) => ({
        id: row.id,
        assetId: row.asset_id,
        assetTag: row.asset_tag,
        assetName: row.asset_name,
        vendor: row.vendor,
        contractReference: row.contract_reference,
        startDate: row.start_date,
        endDate: row.end_date,
      })),
      totalItems: Number(counted[0]?.total ?? 0),
    };
  }
}
