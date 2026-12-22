import { Injectable } from '@nestjs/common';
import { AuditService } from '../../audit/audit.service';
import type { AuditMetadata } from '../../audit/audit.service';
import { conflict, notFound } from '../../common/app-error';
import type { AuthContext, RequestOrigin } from '../../common/app-request';
import { assertNotStale, staleUnlessWritten } from '../../common/master-data';
import { staleOnWriteConflict } from '../../common/write-conflict';
import { PrismaService } from '../../database/prisma.service';
import type { DatabaseClient } from '../../database/prisma.service';
import { dateOnly, fromDbLicenseType, toDate, toDbLicenseType } from '../license-format';
import { assertLicenseDates, assertSeatTotal } from '../license-rules';
import type { LicenseTypeCode } from '../license-rules';
import { SoftwareLicenseRepository } from '../software-license.repository';
import type { LicenseData, LicenseRecord } from '../software-license.repository';

/** The editable fields as the API receives them: dates as YYYY-MM-DD, cost as a string. */
export interface LicenseInput {
  readonly name: string;
  readonly publisher: string | null;
  readonly vendor: string | null;
  readonly type: LicenseTypeCode;
  readonly totalSeats: number;
  readonly startDate: string | null;
  readonly expiryDate: string | null;
  readonly cost: string | null;
  readonly invoiceNumber: string | null;
  readonly keyReference: string | null;
  readonly notes: string | null;
}

const LABEL = 'licence';
const SERIALIZABLE = { isolationLevel: 'Serializable' } as const;

/** Field order used in audit metadata, so two identical changes always read the same. */
const EDITABLE_FIELDS = [
  'name',
  'publisher',
  'vendor',
  'type',
  'totalSeats',
  'startDate',
  'expiryDate',
  'cost',
  'invoiceNumber',
  'keyReference',
  'notes',
] as const satisfies readonly (keyof LicenseInput)[];

function toData(input: LicenseInput): LicenseData {
  return {
    ...input,
    type: toDbLicenseType(input.type),
    startDate: input.startDate === null ? null : toDate(input.startDate),
    expiryDate: input.expiryDate === null ? null : toDate(input.expiryDate),
  };
}

function comparable(license: LicenseRecord): LicenseInput {
  return {
    ...license,
    type: fromDbLicenseType(license.type),
    startDate: dateOnly(license.startDate),
    expiryDate: dateOnly(license.expiryDate),
    cost: license.cost === null ? null : license.cost.toFixed(2),
  };
}

/**
 * Adds, edits, closes and reopens licences (LIC-1). A licence is never deleted. Edits run in
 * serializable transactions, so a seat assigned at the same moment cannot slip past the checks.
 */
@Injectable()
export class ManageLicenseUseCase {
  constructor(
    private readonly prisma: PrismaService,
    private readonly licenses: SoftwareLicenseRepository,
    private readonly audit: AuditService,
  ) {}

  async create(
    auth: AuthContext,
    input: LicenseInput,
    origin: RequestOrigin,
  ): Promise<LicenseRecord> {
    assertLicenseDates(input.type, input.startDate, input.expiryDate);
    return this.prisma.$transaction(async (transaction) => {
      const created = await this.licenses.create(transaction, toData(input), auth.userId);
      await this.record(transaction, auth, 'license.create', created.id, origin, {
        type: input.type,
        totalSeats: input.totalSeats,
        expiryDate: input.expiryDate,
      });
      return created;
    });
  }

  async update(
    auth: AuthContext,
    id: string,
    input: LicenseInput,
    expectedUpdatedAt: string,
    origin: RequestOrigin,
  ): Promise<LicenseRecord> {
    assertLicenseDates(input.type, input.startDate, input.expiryDate);
    return this.edit(id, expectedUpdatedAt, async (transaction, current) => {
      if (current.isClosed) {
        throw conflict('LICENSE_CLOSED', 'This licence is closed. Reopen it to make changes');
      }
      assertSeatTotal(input.totalSeats, current.usedSeats);
      const updated = staleUnlessWritten(
        await this.licenses.update(transaction, id, toData(input), current.updatedAt),
        LABEL,
      );
      const before = comparable(current);
      const after = comparable(updated);
      const changedFields = EDITABLE_FIELDS.filter((field) => before[field] !== after[field]);
      // Names only: values such as the key reference and notes stay out of the audit log.
      await this.record(transaction, auth, 'license.update', id, origin, { changedFields });
      return updated;
    });
  }

  async setClosed(
    auth: AuthContext,
    id: string,
    isClosed: boolean,
    expectedUpdatedAt: string,
    origin: RequestOrigin,
  ): Promise<LicenseRecord> {
    return this.edit(id, expectedUpdatedAt, async (transaction, current) => {
      if (current.isClosed === isClosed) {
        return current;
      }
      if (isClosed && current.usedSeats > 0) {
        throw conflict('SEATS_IN_USE', 'Release every seat before closing this licence');
      }
      const updated = staleUnlessWritten(
        await this.licenses.update(transaction, id, { isClosed }, current.updatedAt),
        LABEL,
      );
      const action = isClosed ? 'license.close' : 'license.reopen';
      await this.record(transaction, auth, action, id, origin);
      return updated;
    });
  }

  private edit(
    id: string,
    expectedUpdatedAt: string,
    change: (transaction: DatabaseClient, current: LicenseRecord) => Promise<LicenseRecord>,
  ): Promise<LicenseRecord> {
    return staleOnWriteConflict(
      () =>
        this.prisma.$transaction(async (transaction) => {
          const current = await this.licenses.findById(id, transaction);
          if (current === null) {
            throw notFound('Licence not found');
          }
          assertNotStale(current, expectedUpdatedAt, LABEL);
          return change(transaction, current);
        }, SERIALIZABLE),
      LABEL,
    );
  }

  private record(
    database: DatabaseClient,
    auth: AuthContext,
    action: 'license.create' | 'license.update' | 'license.close' | 'license.reopen',
    id: string,
    origin: RequestOrigin,
    metadata?: AuditMetadata,
  ): Promise<void> {
    return this.audit.record(database, {
      actorId: auth.userId,
      action,
      entityType: 'software_license',
      entityId: id,
      outcome: 'SUCCESS',
      ...(metadata === undefined ? {} : { metadata }),
      origin,
    });
  }
}
