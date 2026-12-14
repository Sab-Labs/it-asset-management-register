import { Injectable } from '@nestjs/common';
import type { SortDirection } from '../common/master-data';
import { toSkipTake } from '../common/pagination';
import type { PageRequest, PageResult } from '../common/pagination';
import { PrismaService } from '../database/prisma.service';
import type { DatabaseClient } from '../database/prisma.service';
import type { Prisma } from '../generated/prisma/client';

const DEPARTMENT_SELECT = {
  id: true,
  code: true,
  name: true,
  description: true,
  isActive: true,
  createdAt: true,
  updatedAt: true,
  manager: { select: { id: true, fullName: true } },
  _count: { select: { employees: { where: { employmentStatus: 'ACTIVE' } } } },
} satisfies Prisma.DepartmentSelect;

export type DepartmentRecord = Prisma.DepartmentGetPayload<{ select: typeof DEPARTMENT_SELECT }>;

export const DEPARTMENT_SORT_FIELDS = ['code', 'name', 'createdAt'] as const;
export type DepartmentSortField = (typeof DEPARTMENT_SORT_FIELDS)[number];

export interface DepartmentListFilter extends PageRequest {
  readonly search: string | undefined;
  readonly isActive: boolean | undefined;
  readonly sortBy: DepartmentSortField;
  readonly sortDirection: SortDirection;
}

export interface DepartmentData {
  readonly name: string;
  readonly description: string | null;
  readonly managerEmployeeId: string | null;
}

@Injectable()
export class DepartmentRepository {
  constructor(private readonly prisma: PrismaService) {}

  async list(filter: DepartmentListFilter): Promise<PageResult<DepartmentRecord>> {
    const where: Prisma.DepartmentWhereInput = {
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
      this.prisma.department.findMany({
        where,
        select: DEPARTMENT_SELECT,
        // Sort column comes from an allow-list; the id keeps pages stable.
        orderBy: [{ [filter.sortBy]: filter.sortDirection }, { id: 'asc' }],
        ...toSkipTake(filter),
      }),
      this.prisma.department.count({ where }),
    ]);
    return { items, totalItems };
  }

  findById(id: string, database: DatabaseClient = this.prisma): Promise<DepartmentRecord | null> {
    return database.department.findUnique({ where: { id }, select: DEPARTMENT_SELECT });
  }

  async isCodeTaken(database: DatabaseClient, code: string): Promise<boolean> {
    return (await database.department.count({ where: { code } })) > 0;
  }

  create(database: DatabaseClient, code: string, data: DepartmentData): Promise<DepartmentRecord> {
    return database.department.create({ data: { code, ...data }, select: DEPARTMENT_SELECT });
  }

  // Conditional on the version the caller read: a simultaneous edit makes this match nothing.
  async update(
    database: DatabaseClient,
    id: string,
    data: DepartmentData,
    expectedUpdatedAt: Date,
  ): Promise<DepartmentRecord | null> {
    const { count } = await database.department.updateMany({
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
  ): Promise<DepartmentRecord | null> {
    const { count } = await database.department.updateMany({
      where: { id, updatedAt: expectedUpdatedAt },
      data: { isActive },
    });
    return count === 0 ? null : this.findById(id, database);
  }

  findEmployeeStatus(
    database: DatabaseClient,
    employeeId: string,
  ): Promise<{ employmentStatus: 'ACTIVE' | 'INACTIVE' } | null> {
    return database.employee.findUnique({
      where: { id: employeeId },
      select: { employmentStatus: true },
    });
  }
}
