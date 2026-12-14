import { Injectable } from '@nestjs/common';
import { toSkipTake } from '../common/pagination';
import type { PageRequest, PageResult } from '../common/pagination';
import { PrismaService } from '../database/prisma.service';
import type { DatabaseClient } from '../database/prisma.service';
import type { Prisma } from '../generated/prisma/client';
import { SUPER_ADMIN_ROLE_CODE } from '../roles/role-definitions';

// The password hash and token version are deliberately absent: they never leave this layer.
const USER_SELECT = {
  id: true,
  email: true,
  isActive: true,
  mustChangePassword: true,
  lockedUntil: true,
  lastLoginAt: true,
  createdAt: true,
  updatedAt: true,
  employee: {
    select: {
      id: true,
      employeeCode: true,
      fullName: true,
      contactNumber: true,
      designation: true,
      department: { select: { id: true, name: true } },
    },
  },
  userRoles: {
    select: { role: { select: { code: true, name: true } } },
    orderBy: { role: { code: 'asc' } },
  },
} satisfies Prisma.UserSelect;

export type UserRecord = Prisma.UserGetPayload<{ select: typeof USER_SELECT }>;

export const USER_SORT_FIELDS = ['email', 'createdAt', 'lastLoginAt'] as const;
export type UserSortField = (typeof USER_SORT_FIELDS)[number];
export type SortDirection = 'asc' | 'desc';

export interface UserListFilter extends PageRequest {
  readonly search: string | undefined;
  readonly isActive: boolean | undefined;
  readonly roleCode: string | undefined;
  readonly sortBy: UserSortField;
  readonly sortDirection: SortDirection;
}

export interface NewUser {
  readonly email: string;
  readonly passwordHash: string;
  readonly temporaryPasswordExpiresAt: Date;
  readonly roleIds: readonly string[];
  readonly assignedById: string;
}

// Sort columns come from this fixed map, never from the request text.
const ORDER_BY: Record<
  UserSortField,
  (direction: SortDirection) => Prisma.UserOrderByWithRelationInput
> = {
  email: (direction) => ({ email: direction }),
  createdAt: (direction) => ({ createdAt: direction }),
  lastLoginAt: (direction) => ({ lastLoginAt: { sort: direction, nulls: 'last' } }),
};

@Injectable()
export class UserRepository {
  constructor(private readonly prisma: PrismaService) {}

  async list(filter: UserListFilter): Promise<PageResult<UserRecord>> {
    const where: Prisma.UserWhereInput = {
      ...(filter.isActive === undefined ? {} : { isActive: filter.isActive }),
      ...(filter.roleCode === undefined
        ? {}
        : { userRoles: { some: { role: { code: filter.roleCode } } } }),
      ...(filter.search === undefined
        ? {}
        : {
            OR: [
              { email: { contains: filter.search, mode: 'insensitive' } },
              { employee: { is: { fullName: { contains: filter.search, mode: 'insensitive' } } } },
            ],
          }),
    };
    const [items, totalItems] = await this.prisma.$transaction([
      this.prisma.user.findMany({
        where,
        select: USER_SELECT,
        // The id breaks ties so pages never overlap or skip rows.
        orderBy: [ORDER_BY[filter.sortBy](filter.sortDirection), { id: 'asc' }],
        ...toSkipTake(filter),
      }),
      this.prisma.user.count({ where }),
    ]);
    return { items, totalItems };
  }

  findById(userId: string, database: DatabaseClient = this.prisma): Promise<UserRecord | null> {
    return database.user.findUnique({ where: { id: userId }, select: USER_SELECT });
  }

  async isEmailTaken(email: string, exceptUserId?: string): Promise<boolean> {
    const existing = await this.prisma.user.findUnique({ where: { email }, select: { id: true } });
    return existing !== null && existing.id !== exceptUserId;
  }

  findRolesByCodes(
    database: DatabaseClient,
    codes: readonly string[],
  ): Promise<{ id: string; code: string }[]> {
    return database.role.findMany({
      where: { code: { in: [...codes] } },
      select: { id: true, code: true },
    });
  }

  /** Active Super Admins other than the given user: zero means that user is the last one. */
  countOtherActiveSuperAdmins(database: DatabaseClient, exceptUserId: string): Promise<number> {
    return database.user.count({
      where: {
        id: { not: exceptUserId },
        isActive: true,
        userRoles: { some: { role: { code: SUPER_ADMIN_ROLE_CODE } } },
      },
    });
  }

  create(database: DatabaseClient, user: NewUser): Promise<UserRecord> {
    return database.user.create({
      data: {
        email: user.email,
        passwordHash: user.passwordHash,
        mustChangePassword: true,
        temporaryPasswordExpiresAt: user.temporaryPasswordExpiresAt,
        userRoles: {
          create: user.roleIds.map((roleId) => ({ roleId, assignedById: user.assignedById })),
        },
      },
      select: USER_SELECT,
    });
  }

  // Conditional on the version the caller read: a simultaneous edit makes this match nothing (CC-02).
  async updateEmail(
    database: DatabaseClient,
    userId: string,
    email: string,
    expectedUpdatedAt: Date,
  ): Promise<UserRecord | null> {
    const { count } = await database.user.updateMany({
      where: { id: userId, updatedAt: expectedUpdatedAt },
      data: { email },
    });
    return count === 0
      ? null
      : database.user.findUnique({ where: { id: userId }, select: USER_SELECT });
  }

  /** Deactivating also invalidates every access token the user holds. */
  setActive(database: DatabaseClient, userId: string, isActive: boolean): Promise<UserRecord> {
    return database.user.update({
      where: { id: userId },
      data: isActive
        ? { isActive: true, failedLoginCount: 0, lockedUntil: null }
        : { isActive: false, tokenVersion: { increment: 1 } },
      select: USER_SELECT,
    });
  }

  async replaceRoles(
    database: DatabaseClient,
    userId: string,
    roleIds: readonly string[],
    assignedById: string,
  ): Promise<UserRecord> {
    await database.userRole.deleteMany({ where: { userId, roleId: { notIn: [...roleIds] } } });
    await database.userRole.createMany({
      data: roleIds.map((roleId) => ({ userId, roleId, assignedById })),
      // Roles the user already holds keep their original assignment record.
      skipDuplicates: true,
    });
    return database.user.update({
      where: { id: userId },
      data: { tokenVersion: { increment: 1 } },
      select: USER_SELECT,
    });
  }

  setTemporaryPassword(
    database: DatabaseClient,
    userId: string,
    passwordHash: string,
    expiresAt: Date,
  ): Promise<UserRecord> {
    return database.user.update({
      where: { id: userId },
      data: {
        passwordHash,
        mustChangePassword: true,
        temporaryPasswordExpiresAt: expiresAt,
        passwordChangedAt: new Date(),
        failedLoginCount: 0,
        lockedUntil: null,
        tokenVersion: { increment: 1 },
      },
      select: USER_SELECT,
    });
  }

  async updateContactNumber(
    database: DatabaseClient,
    employeeId: string,
    contactNumber: string | null,
  ): Promise<void> {
    await database.employee.update({ where: { id: employeeId }, data: { contactNumber } });
  }
}
