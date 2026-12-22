import { Injectable } from '@nestjs/common';
import { OPEN_ASSIGNMENT_STATUSES } from '../assignments/assignment-rules';
import type { SortDirection } from '../common/master-data';
import { toSkipTake } from '../common/pagination';
import type { PageRequest, PageResult } from '../common/pagination';
import { PrismaService } from '../database/prisma.service';
import type { DatabaseClient } from '../database/prisma.service';
import type { Prisma } from '../generated/prisma/client';

const EMPLOYEE_SELECT = {
  id: true,
  employeeCode: true,
  fullName: true,
  email: true,
  contactNumber: true,
  designation: true,
  employmentStatus: true,
  createdAt: true,
  updatedAt: true,
  department: { select: { id: true, name: true } },
  location: { select: { id: true, name: true } },
  reportingManager: { select: { id: true, fullName: true } },
  user: { select: { id: true, email: true } },
  _count: { select: { managedDepartments: { where: { isActive: true } } } },
} satisfies Prisma.EmployeeSelect;

export type EmployeeRecord = Prisma.EmployeeGetPayload<{ select: typeof EMPLOYEE_SELECT }>;

export const EMPLOYEE_SORT_FIELDS = ['employeeCode', 'fullName', 'createdAt'] as const;
export type EmployeeSortField = (typeof EMPLOYEE_SORT_FIELDS)[number];

export interface EmployeeListFilter extends PageRequest {
  readonly search: string | undefined;
  readonly isActive: boolean | undefined;
  readonly departmentId: string | undefined;
  readonly locationId: string | undefined;
  readonly sortBy: EmployeeSortField;
  readonly sortDirection: SortDirection;
}

export interface EmployeeData {
  readonly fullName: string;
  readonly email: string;
  readonly contactNumber: string | null;
  readonly designation: string | null;
  readonly departmentId: string | null;
  readonly locationId: string | null;
  readonly reportingManagerId: string | null;
  readonly userId: string | null;
}

@Injectable()
export class EmployeeRepository {
  constructor(private readonly prisma: PrismaService) {}

  async list(filter: EmployeeListFilter): Promise<PageResult<EmployeeRecord>> {
    const where: Prisma.EmployeeWhereInput = {
      ...(filter.isActive === undefined
        ? {}
        : { employmentStatus: filter.isActive ? 'ACTIVE' : 'INACTIVE' }),
      ...(filter.departmentId === undefined ? {} : { departmentId: filter.departmentId }),
      ...(filter.locationId === undefined ? {} : { locationId: filter.locationId }),
      ...(filter.search === undefined
        ? {}
        : {
            OR: [
              { employeeCode: { contains: filter.search, mode: 'insensitive' } },
              { fullName: { contains: filter.search, mode: 'insensitive' } },
              { email: { contains: filter.search, mode: 'insensitive' } },
            ],
          }),
    };
    const [items, totalItems] = await this.prisma.$transaction([
      this.prisma.employee.findMany({
        where,
        select: EMPLOYEE_SELECT,
        // Sort column comes from an allow-list; the id keeps pages stable.
        orderBy: [{ [filter.sortBy]: filter.sortDirection }, { id: 'asc' }],
        ...toSkipTake(filter),
      }),
      this.prisma.employee.count({ where }),
    ]);
    return { items, totalItems };
  }

  findById(id: string, database: DatabaseClient = this.prisma): Promise<EmployeeRecord | null> {
    return database.employee.findUnique({ where: { id }, select: EMPLOYEE_SELECT });
  }

  async findManagerId(database: DatabaseClient, id: string): Promise<string | null> {
    const employee = await database.employee.findUnique({
      where: { id },
      select: { reportingManagerId: true },
    });
    return employee?.reportingManagerId ?? null;
  }

  async isCodeTaken(database: DatabaseClient, employeeCode: string): Promise<boolean> {
    return (await database.employee.count({ where: { employeeCode } })) > 0;
  }

  async isEmailTaken(database: DatabaseClient, email: string, exceptId?: string): Promise<boolean> {
    const existing = await database.employee.findUnique({ where: { email }, select: { id: true } });
    return existing !== null && existing.id !== exceptId;
  }

  /** Whether the user account is already linked to a different employee record. */
  async isUserLinked(
    database: DatabaseClient,
    userId: string,
    exceptId?: string,
  ): Promise<boolean> {
    const existing = await database.employee.findUnique({
      where: { userId },
      select: { id: true },
    });
    return existing !== null && existing.id !== exceptId;
  }

  async userExists(database: DatabaseClient, userId: string): Promise<boolean> {
    return (await database.user.count({ where: { id: userId } })) > 0;
  }

  async isDepartmentActive(database: DatabaseClient, id: string): Promise<boolean> {
    return (await database.department.count({ where: { id, isActive: true } })) > 0;
  }

  async isLocationActive(database: DatabaseClient, id: string): Promise<boolean> {
    return (await database.location.count({ where: { id, isActive: true } })) > 0;
  }

  async isEmployeeActive(database: DatabaseClient, id: string): Promise<boolean> {
    return (await database.employee.count({ where: { id, employmentStatus: 'ACTIVE' } })) > 0;
  }

  create(
    database: DatabaseClient,
    employeeCode: string,
    data: EmployeeData,
  ): Promise<EmployeeRecord> {
    return database.employee.create({ data: { employeeCode, ...data }, select: EMPLOYEE_SELECT });
  }

  // Conditional on the version the caller read: a simultaneous edit makes this match nothing.
  async update(
    database: DatabaseClient,
    id: string,
    data: EmployeeData,
    expectedUpdatedAt: Date,
  ): Promise<EmployeeRecord | null> {
    const { count } = await database.employee.updateMany({
      where: { id, updatedAt: expectedUpdatedAt },
      data,
    });
    return count === 0 ? null : this.findById(id, database);
  }

  /** FUN-21: whether the employee holds, or is about to receive, an asset. */
  async holdsAssets(database: DatabaseClient, id: string): Promise<boolean> {
    const count = await database.assetAssignment.count({
      where: { employeeId: id, status: { in: OPEN_ASSIGNMENT_STATUSES } },
    });
    return count > 0;
  }

  /** LIC-2: whether the employee holds a software licence seat. */
  async holdsLicenses(database: DatabaseClient, id: string): Promise<boolean> {
    const count = await database.softwareLicenseSeat.count({
      where: { employeeId: id, releasedAt: null },
    });
    return count > 0;
  }

  // Conditional on the version the caller read: a simultaneous edit makes this match nothing.
  async setActive(
    database: DatabaseClient,
    id: string,
    isActive: boolean,
    expectedUpdatedAt: Date,
  ): Promise<EmployeeRecord | null> {
    const { count } = await database.employee.updateMany({
      where: { id, updatedAt: expectedUpdatedAt },
      data: { employmentStatus: isActive ? 'ACTIVE' : 'INACTIVE' },
    });
    return count === 0 ? null : this.findById(id, database);
  }
}
