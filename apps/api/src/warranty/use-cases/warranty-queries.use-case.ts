import { Injectable } from '@nestjs/common';
import { todayInTimeZone } from '../../assignments/assignment-rules';
import { notFound } from '../../common/app-error';
import { toSkipTake } from '../../common/pagination';
import type { PageRequest } from '../../common/pagination';
import { WarrantyRepository } from '../warranty.repository';
import type {
  AssetWarrantyRecord,
  ContractEndingRecord,
  ContractRecord,
  WarrantyEndingRecord,
} from '../warranty.repository';
import { expiryOf, expiryWindow } from '../warranty-rules';
import type { Expiry } from '../warranty-rules';

export interface AssetWarrantyView {
  readonly asset: AssetWarrantyRecord;
  readonly expiry: Expiry | null;
  readonly contracts: readonly { readonly contract: ContractRecord; readonly expiry: Expiry }[];
}

export interface ExpiryPage<Row> {
  readonly items: readonly { readonly row: Row; readonly expiry: Expiry }[];
  readonly totalItems: number;
}

const dateOf = (value: Date): string => value.toISOString().slice(0, 10);

const toDate = (value: string): Date => new Date(`${value}T00:00:00Z`);

/** Reads warranty and AMC data with expiry states counted from today in the organization's zone. */
@Injectable()
export class WarrantyQueriesUseCase {
  constructor(private readonly warranty: WarrantyRepository) {}

  private async clock(): Promise<{ today: string; reminderDays: readonly number[] }> {
    const settings = await this.warranty.settings();
    return {
      today: todayInTimeZone(settings.timeZone, new Date()),
      reminderDays: settings.warrantyReminderDays,
    };
  }

  /** The expiry state of one end date, counted the same way as every read. */
  async expiryOf(endDate: Date): Promise<Expiry> {
    const { today, reminderDays } = await this.clock();
    return expiryOf(dateOf(endDate), today, reminderDays);
  }

  async forAsset(assetId: string): Promise<AssetWarrantyView> {
    const asset = await this.warranty.findAsset(assetId);
    if (asset === null) {
      throw notFound('Asset not found');
    }
    const { today, reminderDays } = await this.clock();
    const contracts = await this.warranty.contractsOf(assetId);
    return {
      asset,
      expiry:
        asset.warrantyEndDate === null
          ? null
          : expiryOf(dateOf(asset.warrantyEndDate), today, reminderDays),
      contracts: contracts.map((contract) => ({
        contract,
        expiry: expiryOf(dateOf(contract.endDate), today, reminderDays),
      })),
    };
  }

  async expiringWarranties(
    state: 'expiring' | 'expired',
    page: PageRequest,
  ): Promise<ExpiryPage<WarrantyEndingRecord>> {
    const { today, reminderDays } = await this.clock();
    const window = expiryWindow(state, today, reminderDays);
    const { skip, take } = toSkipTake(page);
    const result = await this.warranty.warrantiesEnding(
      {
        ...(window.from === undefined ? {} : { from: toDate(window.from) }),
        to: toDate(window.to),
        order: state === 'expired' ? 'desc' : 'asc',
      },
      skip,
      take,
    );
    return {
      items: result.items.map((row) => ({
        row,
        expiry: expiryOf(dateOf(row.warrantyEndDate), today, reminderDays),
      })),
      totalItems: result.totalItems,
    };
  }

  async renewalsDue(
    state: 'due' | 'expired',
    page: PageRequest,
  ): Promise<ExpiryPage<ContractEndingRecord>> {
    const { today, reminderDays } = await this.clock();
    const window = expiryWindow(state === 'due' ? 'expiring' : 'expired', today, reminderDays);
    const { skip, take } = toSkipTake(page);
    const result = await this.warranty.latestContractsEnding(
      {
        ...(window.from === undefined ? {} : { from: toDate(window.from) }),
        to: toDate(window.to),
        order: state === 'expired' ? 'desc' : 'asc',
      },
      skip,
      take,
    );
    return {
      items: result.items.map((row) => ({
        row,
        expiry: expiryOf(dateOf(row.endDate), today, reminderDays),
      })),
      totalItems: result.totalItems,
    };
  }
}
