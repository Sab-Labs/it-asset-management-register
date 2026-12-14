import { Injectable } from '@nestjs/common';
import type { SortDirection } from '../common/master-data';
import { toSkipTake } from '../common/pagination';
import type { PageRequest, PageResult } from '../common/pagination';
import { PrismaService } from '../database/prisma.service';
import type { DatabaseClient } from '../database/prisma.service';
import type { Prisma } from '../generated/prisma/client';

const LOCATION_SELECT = {
  id: true,
  code: true,
  name: true,
  address: true,
  isActive: true,
  createdAt: true,
  updatedAt: true,
  _count: { select: { employees: { where: { employmentStatus: 'ACTIVE' } } } },
} satisfies Prisma.LocationSelect;

export type LocationRecord = Prisma.LocationGetPayload<{ select: typeof LOCATION_SELECT }>;

export const LOCATION_SORT_FIELDS = ['code', 'name', 'createdAt'] as const;
export type LocationSortField = (typeof LOCATION_SORT_FIELDS)[number];

export interface LocationListFilter extends PageRequest {
  readonly search: string | undefined;
  readonly isActive: boolean | undefined;
  readonly sortBy: LocationSortField;
  readonly sortDirection: SortDirection;
}

export interface LocationData {
  readonly name: string;
  readonly address: string | null;
}

@Injectable()
export class LocationRepository {
  constructor(private readonly prisma: PrismaService) {}

  async list(filter: LocationListFilter): Promise<PageResult<LocationRecord>> {
    const where: Prisma.LocationWhereInput = {
      ...(filter.isActive === undefined ? {} : { isActive: filter.isActive }),
      ...(filter.search === undefined
        ? {}
        : {
            OR: [
              { code: { contains: filter.search, mode: 'insensitive' } },
              { name: { contains: filter.search, mode: 'insensitive' } },
            ],
          }),
    };
    const [items, totalItems] = await this.prisma.$transaction([
      this.prisma.location.findMany({
        where,
        select: LOCATION_SELECT,
        // Sort column comes from an allow-list; the id keeps pages stable.
        orderBy: [{ [filter.sortBy]: filter.sortDirection }, { id: 'asc' }],
        ...toSkipTake(filter),
      }),
      this.prisma.location.count({ where }),
    ]);
    return { items, totalItems };
  }

  findById(id: string, database: DatabaseClient = this.prisma): Promise<LocationRecord | null> {
    return database.location.findUnique({ where: { id }, select: LOCATION_SELECT });
  }

  async isCodeTaken(database: DatabaseClient, code: string): Promise<boolean> {
    return (await database.location.count({ where: { code } })) > 0;
  }

  create(database: DatabaseClient, code: string, data: LocationData): Promise<LocationRecord> {
    return database.location.create({ data: { code, ...data }, select: LOCATION_SELECT });
  }

  // Conditional on the version the caller read: a simultaneous edit makes this match nothing.
  async update(
    database: DatabaseClient,
    id: string,
    data: LocationData,
    expectedUpdatedAt: Date,
  ): Promise<LocationRecord | null> {
    const { count } = await database.location.updateMany({
      where: { id, updatedAt: expectedUpdatedAt },
      data,
    });
    return count === 0 ? null : this.findById(id, database);
  }

  // Conditional on the version the caller read: a simultaneous edit makes this match nothing.
  async setActive(
    database: DatabaseClient,
    id: string,
    isActive: boolean,
    expectedUpdatedAt: Date,
  ): Promise<LocationRecord | null> {
    const { count } = await database.location.updateMany({
      where: { id, updatedAt: expectedUpdatedAt },
      data: { isActive },
    });
    return count === 0 ? null : this.findById(id, database);
  }
}
