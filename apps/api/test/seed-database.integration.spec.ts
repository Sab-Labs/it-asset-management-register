import { DEFAULT_ASSET_CATEGORIES } from '../src/asset-categories/default-categories';
import { verifyPassword } from '../src/auth/password-hasher';
import { PERMISSION_DEFINITIONS } from '../src/auth/permission-definitions';
import { seedDatabase } from '../src/database/seed/seed-database';
import type { PrismaClient } from '../src/generated/prisma/client';
import { ROLE_DEFINITIONS } from '../src/roles/role-definitions';
import { clearTestData, createTestPrismaClient } from './support/test-database';

// Synthetic values only; none of these is a real credential.
const ADMIN = { email: 'admin@example.test', password: 'synthetic-Passphrase-01' };

describe('seedDatabase', () => {
  let prisma: PrismaClient;

  beforeAll(() => {
    prisma = createTestPrismaClient();
  });

  beforeEach(async () => {
    await clearTestData(prisma);
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  async function readGrants(): Promise<Record<string, string[]>> {
    const roles = await prisma.role.findMany({
      select: {
        code: true,
        rolePermissions: { select: { permission: { select: { code: true } } } },
      },
    });
    return Object.fromEntries(
      roles.map((role) => [
        role.code,
        role.rolePermissions.map((grant) => grant.permission.code).sort(),
      ]),
    );
  }

  it('creates every permission and system role defined in code', async () => {
    await seedDatabase(prisma, ADMIN);

    const permissions = await prisma.permission.findMany({ select: { code: true } });
    const roles = await prisma.role.findMany({ select: { code: true, isSystem: true } });

    expect(permissions.map((permission) => permission.code).sort()).toEqual(
      PERMISSION_DEFINITIONS.map((permission) => permission.code).sort(),
    );
    expect(roles.map((role) => role.code).sort()).toEqual(
      ROLE_DEFINITIONS.map((role) => role.code).sort(),
    );
    expect(roles.every((role) => role.isSystem)).toBe(true);
  });

  it('grants each role exactly the permissions defined for it', async () => {
    await seedDatabase(prisma, ADMIN);

    const expected = Object.fromEntries(
      ROLE_DEFINITIONS.map((role) => [role.code, [...role.permissionCodes].sort()]),
    );
    await expect(readGrants()).resolves.toEqual(expected);
  });

  it('creates the first Super Admin with a hashed password and a forced password change', async () => {
    const result = await seedDatabase(prisma, ADMIN);

    const user = await prisma.user.findUniqueOrThrow({
      where: { email: ADMIN.email },
      include: { userRoles: { include: { role: true } } },
    });

    expect(result).toEqual({ isAdminCreated: true });
    expect(user.isActive).toBe(true);
    expect(user.mustChangePassword).toBe(true);
    expect(user.userRoles.map((userRole) => userRole.role.code)).toEqual(['super_admin']);
    expect(user.passwordHash).toMatch(/^\$argon2id\$/);
    expect(user.passwordHash).not.toContain(ADMIN.password);
    await expect(verifyPassword(ADMIN.password, user.passwordHash)).resolves.toBe(true);
  });

  it('records an audit entry for the created admin that holds no credential material', async () => {
    await seedDatabase(prisma, ADMIN);

    const user = await prisma.user.findUniqueOrThrow({ where: { email: ADMIN.email } });
    const entries = await prisma.auditLog.findMany();

    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({
      action: 'user.seeded',
      entityType: 'user',
      entityId: user.id,
      actorId: null,
      outcome: 'SUCCESS',
    });
    const serialized = JSON.stringify(entries);
    expect(serialized).not.toContain(ADMIN.password);
    expect(serialized).not.toContain(user.passwordHash);
  });

  it('is idempotent: a second run adds nothing and leaves the admin untouched', async () => {
    await seedDatabase(prisma, ADMIN);
    const before = await prisma.user.findUniqueOrThrow({ where: { email: ADMIN.email } });
    const grantsBefore = await readGrants();

    const result = await seedDatabase(prisma, ADMIN);

    const after = await prisma.user.findUniqueOrThrow({ where: { email: ADMIN.email } });
    expect(result).toEqual({ isAdminCreated: false });
    expect(after.passwordHash).toBe(before.passwordHash);
    expect(after.updatedAt).toEqual(before.updatedAt);
    await expect(prisma.user.count()).resolves.toBe(1);
    await expect(prisma.role.count()).resolves.toBe(ROLE_DEFINITIONS.length);
    await expect(prisma.permission.count()).resolves.toBe(PERMISSION_DEFINITIONS.length);
    await expect(prisma.auditLog.count()).resolves.toBe(1);
    await expect(readGrants()).resolves.toEqual(grantsBefore);
  });

  it('does not overwrite the admin password when re-run with a different one', async () => {
    await seedDatabase(prisma, ADMIN);

    await seedDatabase(prisma, { ...ADMIN, password: 'another-synthetic-Pass-02' });

    const user = await prisma.user.findUniqueOrThrow({ where: { email: ADMIN.email } });
    await expect(verifyPassword(ADMIN.password, user.passwordHash)).resolves.toBe(true);
    await expect(verifyPassword('another-synthetic-Pass-02', user.passwordHash)).resolves.toBe(
      false,
    );
  });

  it('does not create a second Super Admin when re-run with a different email', async () => {
    await seedDatabase(prisma, ADMIN);

    const result = await seedDatabase(prisma, { ...ADMIN, email: 'second-admin@example.test' });

    expect(result).toEqual({ isAdminCreated: false });
    await expect(prisma.user.count()).resolves.toBe(1);
  });

  it('removes a grant on a system role that the code no longer defines', async () => {
    await seedDatabase(prisma, ADMIN);
    const employee = await prisma.role.findUniqueOrThrow({ where: { code: 'employee' } });
    const manageUsers = await prisma.permission.findUniqueOrThrow({
      where: { code: 'admin.users.manage' },
    });
    await prisma.rolePermission.create({
      data: { roleId: employee.id, permissionId: manageUsers.id },
    });

    await seedDatabase(prisma, ADMIN);

    const grants = await readGrants();
    expect(grants['employee']).toEqual([
      'assets.read.own',
      'assignments.acknowledge',
      'categories.read',
      'departments.read',
      'locations.read',
      'maintenance.request',
      'notifications.read',
      'returns.acknowledge',
      'settings.read',
    ]);
  });

  it('creates the 15 default asset categories as system categories', async () => {
    await seedDatabase(prisma, ADMIN);

    const categories = await prisma.assetCategory.findMany({ orderBy: { name: 'asc' } });
    expect(categories.map((category) => category.name)).toEqual(
      DEFAULT_ASSET_CATEGORIES.map((category) => category.name).sort(),
    );
    expect(categories).toHaveLength(15);
    expect(categories.every((category) => category.isSystem)).toBe(true);
    // LIC-1: software licences have their own register, so their old category starts inactive.
    expect(categories.filter((category) => !category.isActive).map(({ code }) => code)).toEqual([
      'SOFTWARE_LICENSE',
    ]);
    expect(categories.every((category) => Array.isArray(category.customFieldDefinitions))).toBe(
      true,
    );
  });

  it('restores a missing organization settings row with the defaults', async () => {
    await prisma.organizationSettings.deleteMany();

    await seedDatabase(prisma, ADMIN);

    const rows = await prisma.organizationSettings.findMany();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      id: 1,
      name: 'My Organization',
      currency: 'USD',
      timeZone: 'UTC',
      assetTagPrefix: 'AST',
      allocationApprovalEnabled: false,
      warrantyReminderDays: [90, 60, 30, 0],
    });
  });

  it('keeps an administrator’s organization settings on a re-run', async () => {
    await seedDatabase(prisma, ADMIN);
    await prisma.organizationSettings.update({
      where: { id: 1 },
      data: { currency: 'INR', assetTagPrefix: 'IT', allocationApprovalEnabled: true },
    });

    await seedDatabase(prisma, ADMIN);

    const rows = await prisma.organizationSettings.findMany();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      currency: 'INR',
      assetTagPrefix: 'IT',
      allocationApprovalEnabled: true,
    });
  });

  it('keeps an administrator’s changes to a default category on a re-run', async () => {
    await seedDatabase(prisma, ADMIN);
    await prisma.assetCategory.update({
      where: { code: 'LAPTOP' },
      data: { description: 'Edited by an administrator', isActive: false },
    });

    await seedDatabase(prisma, ADMIN);

    const laptop = await prisma.assetCategory.findUniqueOrThrow({ where: { code: 'LAPTOP' } });
    expect(laptop).toMatchObject({ description: 'Edited by an administrator', isActive: false });
    expect(await prisma.assetCategory.count()).toBe(15);
  });

  it('leaves the licence category active once an administrator reactivates it', async () => {
    await seedDatabase(prisma, ADMIN);
    await prisma.assetCategory.update({
      where: { code: 'SOFTWARE_LICENSE' },
      data: { isActive: true },
    });

    await seedDatabase(prisma, ADMIN);

    await expect(
      prisma.assetCategory.findUniqueOrThrow({ where: { code: 'SOFTWARE_LICENSE' } }),
    ).resolves.toMatchObject({ isActive: true });
  });

  it('rolls back completely when the admin cannot be created', async () => {
    // An email that violates the database check constraint fails inside the transaction.
    await expect(seedDatabase(prisma, { ...ADMIN, email: '   ' })).rejects.toThrow();

    await expect(prisma.role.count()).resolves.toBe(0);
    await expect(prisma.permission.count()).resolves.toBe(0);
    await expect(prisma.user.count()).resolves.toBe(0);
    await expect(prisma.auditLog.count()).resolves.toBe(0);
    await expect(prisma.assetCategory.count()).resolves.toBe(0);
  });
});
