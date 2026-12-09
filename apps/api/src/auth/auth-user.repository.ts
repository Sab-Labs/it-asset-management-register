import { Injectable } from '@nestjs/common';
import type { AuthContext } from '../common/app-request';
import { PrismaService } from '../database/prisma.service';
import type { DatabaseClient } from '../database/prisma.service';

export interface LoginCandidate {
  readonly id: string;
  readonly email: string;
  readonly passwordHash: string;
  readonly isActive: boolean;
  readonly mustChangePassword: boolean;
  readonly temporaryPasswordExpiresAt: Date | null;
  readonly lockedUntil: Date | null;
  readonly tokenVersion: number;
  readonly updatedAt: Date;
}

export interface CurrentUserRecord {
  readonly id: string;
  readonly email: string;
  readonly mustChangePassword: boolean;
  readonly roles: readonly { code: string; name: string }[];
  readonly permissions: readonly string[];
  readonly employee:
    | {
        id: string;
        employeeCode: string;
        fullName: string;
        departmentId: string | null;
        departmentName: string | null;
      }
    | undefined;
}

const LOGIN_CANDIDATE_SELECT = {
  id: true,
  email: true,
  passwordHash: true,
  isActive: true,
  mustChangePassword: true,
  temporaryPasswordExpiresAt: true,
  lockedUntil: true,
  tokenVersion: true,
  updatedAt: true,
} as const;

@Injectable()
export class AuthUserRepository {
  constructor(private readonly prisma: PrismaService) {}

  findLoginCandidateByEmail(email: string): Promise<LoginCandidate | null> {
    return this.prisma.user.findUnique({ where: { email }, select: LOGIN_CANDIDATE_SELECT });
  }

  findLoginCandidateById(
    userId: string,
    database: DatabaseClient = this.prisma,
  ): Promise<LoginCandidate | null> {
    return database.user.findUnique({ where: { id: userId }, select: LOGIN_CANDIDATE_SELECT });
  }

  /**
   * Loads who the caller is and what they may do, straight from the database.
   * Returns undefined when the user is gone, inactive, or the token was issued
   * before their sessions were revoked.
   */
  async findAuthContext(userId: string, tokenVersion: number): Promise<AuthContext | undefined> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        isActive: true,
        tokenVersion: true,
        mustChangePassword: true,
        employee: { select: { id: true, departmentId: true } },
        userRoles: {
          select: {
            role: {
              select: {
                code: true,
                rolePermissions: { select: { permission: { select: { code: true } } } },
              },
            },
          },
        },
      },
    });
    if (user === null || !user.isActive || user.tokenVersion !== tokenVersion) {
      return undefined;
    }
    const permissions = new Set<string>();
    for (const { role } of user.userRoles) {
      for (const { permission } of role.rolePermissions) {
        permissions.add(permission.code);
      }
    }
    return {
      userId: user.id,
      email: user.email,
      roleCodes: user.userRoles.map(({ role }) => role.code),
      permissions,
      mustChangePassword: user.mustChangePassword,
      employeeId: user.employee?.id,
      departmentId: user.employee?.departmentId ?? undefined,
    };
  }

  async findCurrentUser(userId: string): Promise<CurrentUserRecord | undefined> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        mustChangePassword: true,
        employee: {
          select: {
            id: true,
            employeeCode: true,
            fullName: true,
            departmentId: true,
            department: { select: { name: true } },
          },
        },
        userRoles: {
          select: {
            role: {
              select: {
                code: true,
                name: true,
                rolePermissions: { select: { permission: { select: { code: true } } } },
              },
            },
          },
        },
      },
    });
    if (user === null) {
      return undefined;
    }
    const permissions = new Set<string>();
    for (const { role } of user.userRoles) {
      for (const { permission } of role.rolePermissions) {
        permissions.add(permission.code);
      }
    }
    return {
      id: user.id,
      email: user.email,
      mustChangePassword: user.mustChangePassword,
      roles: user.userRoles
        .map(({ role }) => ({ code: role.code, name: role.name }))
        .sort((a, b) => a.code.localeCompare(b.code)),
      permissions: [...permissions].sort(),
      employee:
        user.employee === null
          ? undefined
          : {
              id: user.employee.id,
              employeeCode: user.employee.employeeCode,
              fullName: user.employee.fullName,
              departmentId: user.employee.departmentId,
              departmentName: user.employee.department?.name ?? null,
            },
    };
  }
}
