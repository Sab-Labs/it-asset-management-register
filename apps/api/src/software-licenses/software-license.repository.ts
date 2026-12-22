import { Injectable } from '@nestjs/common';
import { toSkipTake } from '../common/pagination';
import type { PageRequest, PageResult } from '../common/pagination';
import type { DatabaseClient } from '../database/prisma.service';
import { PrismaService } from '../database/prisma.service';
import type { Prisma } from '../generated/prisma/client';
import type { LicenseType } from '../generated/prisma/enums';
import type { LicenseState } from './license-rules';

const OPEN_SEAT = { releasedAt: null } as const;

const LICENSE_SELECT = {
  id: true,
  name: true,
  publisher: true,
  vendor: true,
  type: true,
  totalSeats: true,
  startDate: true,
  expiryDate: true,
  cost: true,
  invoiceNumber: true,
  keyReference: true,
  notes: true,
  isClosed: true,
  createdAt: true,
  updatedAt: true,
  _count: { select: { seats: { where: OPEN_SEAT } } },
} satisfies Prisma.SoftwareLicenseSelect;

const SEAT_SELECT = {
  id: true,
  assignedAt: true,
  releasedAt: true,
  employee: { select: { id: true, employeeCode: true, fullName: true } },
} satisfies Prisma.SoftwareLicenseSeatSelect;

/** Only what a holder may see: no cost, invoice, key reference, notes or other holders. */
const MY_SEAT_SELECT = {
  assignedAt: true,
  license: {
    select: {
      id: true,
      name: true,
      publisher: true,
      type: true,
      expiryDate: true,
      isClosed: true,
    },
  },
} satisfies Prisma.SoftwareLicenseSeatSelect;

type LicenseRow = Prisma.SoftwareLicenseGetPayload<{ select: typeof LICENSE_SELECT }>;
export type LicenseRecord = Omit<LicenseRow, '_count'> & { readonly usedSeats: number };
export type SeatRecord = Prisma.SoftwareLicenseSeatGetPayload<{ select: typeof SEAT_SELECT }>;
export type MySeatRecord = Prisma.SoftwareLicenseSeatGetPayload<{ select: typeof MY_SEAT_SELECT }>;

export interface LicenseData {
  readonly name: string;
  readonly publisher: string | null;
  readonly vendor: string | null;
  readonly type: LicenseType;
  readonly totalSeats: number;
  readonly startDate: Date | null;
  readonly expiryDate: Date | null;
  readonly cost: string | null;
  readonly invoiceNumber: string | null;
  readonly keyReference: string | null;
  readonly notes: string | null;
}

/** A state to filter by, with the dates that bound it. */
export interface StateWindow {
  readonly state: LicenseState;
  readonly today: Date;
  /** The last day that counts as "expiring". */
  readonly windowEnd: Date;
}

export interface LicenseListFilter {
  readonly search?: string | undefined;
  readonly type?: LicenseType | undefined;
  readonly window?: StateWindow | undefined;
}

function toRecord({ _count, ...license }: LicenseRow): LicenseRecord {
  return { ...license, usedSeats: _count.seats };
}

/** LIKE treats % and _ as wildcards; a search for "50%" means the text itself. */
function escapeLike(text: string): string {
  return text.replace(/[\\%_]/g, '\\$&');
}

function stateFilter({ state, today, windowEnd }: StateWindow): Prisma.SoftwareLicenseWhereInput {
  switch (state) {
    case 'closed':
      return { isClosed: true };
    case 'expired':
      return { isClosed: false, expiryDate: { lt: today } };
    case 'expiring':
      return { isClosed: false, expiryDate: { gte: today, lte: windowEnd } };
    case 'active':
      return {
        isClosed: false,
        OR: [{ expiryDate: null }, { expiryDate: { gt: windowEnd } }],
      };
  }
}

function toWhere(filter: LicenseListFilter): Prisma.SoftwareLicenseWhereInput {
  const and: Prisma.SoftwareLicenseWhereInput[] = [];
  if (filter.type !== undefined) and.push({ type: filter.type });
  if (filter.window !== undefined) and.push(stateFilter(filter.window));
  if (filter.search !== undefined) {
    const contains = { contains: escapeLike(filter.search), mode: 'insensitive' } as const;
    and.push({ OR: [{ name: contains }, { publisher: contains }, { vendor: contains }] });
  }
  return { AND: and };
}

@Injectable()
export class SoftwareLicenseRepository {
  constructor(private readonly prisma: PrismaService) {}

  async list(filter: LicenseListFilter, page: PageRequest): Promise<PageResult<LicenseRecord>> {
    const where = toWhere(filter);
    const [items, totalItems] = await this.prisma.$transaction([
      this.prisma.softwareLicense.findMany({
        where,
        select: LICENSE_SELECT,
        orderBy: [{ name: 'asc' }, { id: 'asc' }],
        ...toSkipTake(page),
      }),
      this.prisma.softwareLicense.count({ where }),
    ]);
    return { items: items.map(toRecord), totalItems };
  }

  async findById(
    id: string,
    database: DatabaseClient = this.prisma,
  ): Promise<LicenseRecord | null> {
    const license = await database.softwareLicense.findUnique({
      where: { id },
      select: LICENSE_SELECT,
    });
    return license === null ? null : toRecord(license);
  }

  async create(
    database: DatabaseClient,
    data: LicenseData,
    createdById: string,
  ): Promise<LicenseRecord> {
    return toRecord(
      await database.softwareLicense.create({
        data: { ...data, createdById },
        select: LICENSE_SELECT,
      }),
    );
  }

  // Conditional on the version the caller read: a simultaneous edit makes this match nothing.
  async update(
    database: DatabaseClient,
    id: string,
    data: LicenseData | { readonly isClosed: boolean },
    expectedUpdatedAt: Date,
  ): Promise<LicenseRecord | null> {
    const { count } = await database.softwareLicense.updateMany({
      where: { id, updatedAt: expectedUpdatedAt },
      data,
    });
    return count === 0 ? null : this.findById(id, database);
  }

  async listSeats(
    licenseId: string,
    status: 'current' | 'past',
    page: PageRequest,
  ): Promise<PageResult<SeatRecord>> {
    const where = {
      licenseId,
      releasedAt: status === 'current' ? null : { not: null },
    } satisfies Prisma.SoftwareLicenseSeatWhereInput;
    const [items, totalItems] = await this.prisma.$transaction([
      this.prisma.softwareLicenseSeat.findMany({
        where,
        select: SEAT_SELECT,
        orderBy: [
          status === 'current' ? { assignedAt: 'desc' } : { releasedAt: 'desc' },
          { id: 'asc' },
        ],
        ...toSkipTake(page),
      }),
      this.prisma.softwareLicenseSeat.count({ where }),
    ]);
    return { items, totalItems };
  }

  async listHeldBy(employeeId: string, page: PageRequest): Promise<PageResult<MySeatRecord>> {
    const where = { employeeId, ...OPEN_SEAT };
    const [items, totalItems] = await this.prisma.$transaction([
      this.prisma.softwareLicenseSeat.findMany({
        where,
        select: MY_SEAT_SELECT,
        orderBy: [{ license: { name: 'asc' } }, { id: 'asc' }],
        ...toSkipTake(page),
      }),
      this.prisma.softwareLicenseSeat.count({ where }),
    ]);
    return { items, totalItems };
  }

  findSeat(database: DatabaseClient, licenseId: string, id: string): Promise<SeatRecord | null> {
    return database.softwareLicenseSeat.findFirst({
      where: { id, licenseId },
      select: SEAT_SELECT,
    });
  }

  async holdsSeat(
    database: DatabaseClient,
    licenseId: string,
    employeeId: string,
  ): Promise<boolean> {
    const count = await database.softwareLicenseSeat.count({
      where: { licenseId, employeeId, ...OPEN_SEAT },
    });
    return count > 0;
  }

  createSeat(
    database: DatabaseClient,
    data: {
      readonly licenseId: string;
      readonly employeeId: string;
      readonly assignedById: string;
    },
  ): Promise<SeatRecord> {
    return database.softwareLicenseSeat.create({ data, select: SEAT_SELECT });
  }

  /** Null when the seat was already released, for example by a second click. */
  async releaseSeat(
    database: DatabaseClient,
    licenseId: string,
    id: string,
    releasedById: string,
  ): Promise<SeatRecord | null> {
    const { count } = await database.softwareLicenseSeat.updateMany({
      where: { id, licenseId, ...OPEN_SEAT },
      data: { releasedAt: new Date(), releasedById },
    });
    return count === 0 ? null : this.findSeat(database, licenseId, id);
  }

  /** Null for an unknown employee. */
  async isActiveEmployee(database: DatabaseClient, id: string): Promise<boolean | null> {
    const employee = await database.employee.findUnique({
      where: { id },
      select: { employmentStatus: true },
    });
    return employee === null ? null : employee.employmentStatus === 'ACTIVE';
  }

  settings(
    database: DatabaseClient = this.prisma,
  ): Promise<{ timeZone: string; warrantyReminderDays: number[] }> {
    return database.organizationSettings.findFirstOrThrow({
      select: { timeZone: true, warrantyReminderDays: true },
    });
  }
}
