import { Injectable } from '@nestjs/common';
import { todayInTimeZone } from '../../assignments/assignment-rules';
import { forbidden, notFound } from '../../common/app-error';
import type { AuthContext } from '../../common/app-request';
import type { PageRequest, PageResult } from '../../common/pagination';
import { addDays, windowDays } from '../../warranty/warranty-rules';
import { termOf, toDate, toDbLicenseType } from '../license-format';
import { licenseState } from '../license-rules';
import type { LicenseState, LicenseTypeCode } from '../license-rules';
import { SoftwareLicenseRepository } from '../software-license.repository';
import type { LicenseRecord, MySeatRecord, SeatRecord } from '../software-license.repository';

export interface LicenseView {
  readonly license: LicenseRecord;
  readonly state: LicenseState;
}

export interface MyLicenseView {
  readonly seat: MySeatRecord;
  readonly state: LicenseState;
}

export interface LicenseFilter {
  readonly search?: string | undefined;
  readonly type?: LicenseTypeCode | undefined;
  readonly state?: LicenseState | undefined;
}

/** Reads licences with their state counted from today in the organization's time zone. */
@Injectable()
export class LicenseQueriesUseCase {
  constructor(private readonly licenses: SoftwareLicenseRepository) {}

  async list(filter: LicenseFilter, page: PageRequest): Promise<PageResult<LicenseView>> {
    const { today, reminderDays } = await this.clock();
    const result = await this.licenses.list(
      {
        search: filter.search,
        type: filter.type === undefined ? undefined : toDbLicenseType(filter.type),
        window:
          filter.state === undefined
            ? undefined
            : {
                state: filter.state,
                today: toDate(today),
                windowEnd: toDate(addDays(today, windowDays(reminderDays))),
              },
      },
      page,
    );
    return {
      items: result.items.map((license) => ({
        license,
        state: licenseState(termOf(license), today, reminderDays),
      })),
      totalItems: result.totalItems,
    };
  }

  async get(id: string): Promise<LicenseView> {
    const license = await this.licenses.findById(id);
    if (license === null) {
      throw notFound('Licence not found');
    }
    return this.view(license);
  }

  /** A written licence with its state, counted the same way as the reads. */
  async view(license: LicenseRecord): Promise<LicenseView> {
    const { today, reminderDays } = await this.clock();
    return { license, state: licenseState(termOf(license), today, reminderDays) };
  }

  async seats(
    licenseId: string,
    status: 'current' | 'past',
    page: PageRequest,
  ): Promise<PageResult<SeatRecord>> {
    if ((await this.licenses.findById(licenseId)) === null) {
      throw notFound('Licence not found');
    }
    return this.licenses.listSeats(licenseId, status, page);
  }

  /** The seats the caller holds now. */
  async mine(auth: AuthContext, page: PageRequest): Promise<PageResult<MyLicenseView>> {
    if (auth.employeeId === undefined) {
      throw forbidden();
    }
    const { today, reminderDays } = await this.clock();
    const result = await this.licenses.listHeldBy(auth.employeeId, page);
    return {
      items: result.items.map((seat) => ({
        seat,
        state: licenseState(termOf(seat.license), today, reminderDays),
      })),
      totalItems: result.totalItems,
    };
  }

  private async clock(): Promise<{ today: string; reminderDays: readonly number[] }> {
    const settings = await this.licenses.settings();
    return {
      today: todayInTimeZone(settings.timeZone, new Date()),
      reminderDays: settings.warrantyReminderDays,
    };
  }
}
