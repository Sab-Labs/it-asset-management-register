import { DEFAULT_ASSET_CATEGORIES } from '../../asset-categories/default-categories';
import { hashPassword } from '../../auth/password-hasher';
import { PERMISSION_DEFINITIONS } from '../../auth/permission-definitions';
import type { PrismaClient } from '../../generated/prisma/client';
import { DATABASE_POOL_LIMITS } from '../database-pool';
import { ROLE_DEFINITIONS, SUPER_ADMIN_ROLE_CODE } from '../../roles/role-definitions';
import type { SeedAdminInput } from './read-seed-admin-input';

export interface SeedResult {
  /** False when a Super Admin already existed and the seed left accounts untouched. */
  readonly isAdminCreated: boolean;
}

/**
 * The seed writes every permission, role and mapping one by one in a single transaction. Prisma's
 * default limit of 5 seconds is too tight on a busy machine, so the limit is explicit and matches
 * the database's idle-in-transaction limit.
 */
export const SEED_TRANSACTION_OPTIONS = {
  timeout: DATABASE_POOL_LIMITS.idleInTransactionTimeoutMs,
} as const;

async function hasSuperAdmin(prisma: Pick<PrismaClient, 'userRole'>): Promise<boolean> {
  const count = await prisma.userRole.count({ where: { role: { code: SUPER_ADMIN_ROLE_CODE } } });
  return count > 0;
}

/**
 * Brings roles, permissions and their mapping in line with the definitions in code, adds any
 * missing default asset categories, and creates the first Super Admin when none exists. Safe to run repeatedly: it never
 * duplicates rows and never changes an existing account or its password.
 */
export async function seedDatabase(
  prisma: PrismaClient,
  admin: SeedAdminInput,
): Promise<SeedResult> {
  // Hashing is deliberately slow, so it happens before the transaction opens.
  const adminPasswordHash = (await hasSuperAdmin(prisma))
    ? undefined
    : await hashPassword(admin.password);

  return prisma.$transaction(async (transaction) => {
    for (const permission of PERMISSION_DEFINITIONS) {
      await transaction.permission.upsert({
        where: { code: permission.code },
        create: { code: permission.code, description: permission.description },
        update: { description: permission.description },
      });
    }
    const permissions = await transaction.permission.findMany({
      select: { id: true, code: true },
    });
    const permissionIdByCode = new Map(
      permissions.map((permission) => [permission.code, permission.id]),
    );

    for (const definition of ROLE_DEFINITIONS) {
      const role = await transaction.role.upsert({
        where: { code: definition.code },
        create: { code: definition.code, name: definition.name, isSystem: true },
        update: { name: definition.name, isSystem: true },
        select: { id: true },
      });
      const permissionIds = definition.permissionCodes.map((code) => {
        const permissionId = permissionIdByCode.get(code);
        if (permissionId === undefined) {
          throw new Error(`Role ${definition.code} references unknown permission ${code}`);
        }
        return permissionId;
      });
      // A system role holds exactly what the code defines: stale grants are removed.
      await transaction.rolePermission.deleteMany({
        where: { roleId: role.id, permissionId: { notIn: permissionIds } },
      });
      await transaction.rolePermission.createMany({
        data: permissionIds.map((permissionId) => ({ roleId: role.id, permissionId })),
        skipDuplicates: true,
      });
    }

    // Created when missing and otherwise left alone, so an administrator's edits survive.
    await transaction.assetCategory.createMany({
      data: DEFAULT_ASSET_CATEGORIES.map((category) => ({ ...category, isSystem: true })),
      skipDuplicates: true,
    });

    // The migration creates the one settings row; this restores it if it was ever removed, and
    // never overwrites values an administrator has set.
    await transaction.organizationSettings.createMany({ data: [{ id: 1 }], skipDuplicates: true });

    // Re-checked inside the transaction in case another seed ran in between.
    if (adminPasswordHash === undefined || (await hasSuperAdmin(transaction))) {
      return { isAdminCreated: false };
    }

    const superAdminRole = await transaction.role.findUniqueOrThrow({
      where: { code: SUPER_ADMIN_ROLE_CODE },
      select: { id: true },
    });
    const user = await transaction.user.create({
      data: {
        email: admin.email,
        passwordHash: adminPasswordHash,
        // The seed password is known to whoever ran the seed, so it must be replaced at first login.
        mustChangePassword: true,
        userRoles: { create: { roleId: superAdminRole.id } },
      },
      select: { id: true },
    });
    await transaction.auditLog.create({
      data: {
        action: 'user.seeded',
        entityType: 'user',
        entityId: user.id,
        outcome: 'SUCCESS',
        metadata: { roleCode: SUPER_ADMIN_ROLE_CODE },
      },
    });
    return { isAdminCreated: true };
  }, SEED_TRANSACTION_OPTIONS);
}
