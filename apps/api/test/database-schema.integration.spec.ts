import type { PrismaClient } from '../src/generated/prisma/client';
import { clearTestData, createTestPrismaClient } from './support/test-database';

// Synthetic placeholder; the schema only requires a non-empty string here.
const PASSWORD_HASH = '$argon2id$v=19$m=19456,t=2,p=1$c3ludGhldGljc2FsdA$c3ludGhldGljaGFzaA';

describe('database schema constraints', () => {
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

  async function createUser(email: string): Promise<{ id: string }> {
    return prisma.user.create({
      data: { email, passwordHash: PASSWORD_HASH },
      select: { id: true },
    });
  }

  describe('users', () => {
    it('applies secure defaults to a new user', async () => {
      const { id } = await createUser('defaults@example.test');

      const user = await prisma.user.findUniqueOrThrow({ where: { id } });

      expect(user).toMatchObject({
        isActive: true,
        mustChangePassword: false,
        failedLoginCount: 0,
        tokenVersion: 0,
        lockedUntil: null,
      });
      expect(user.id).toMatch(/^[0-9a-f-]{36}$/);
    });

    it('rejects a duplicate email that differs only by letter case', async () => {
      await createUser('person@example.test');

      await expect(createUser('Person@Example.TEST')).rejects.toMatchObject({ code: 'P2002' });
    });

    it('finds a user by email regardless of letter case', async () => {
      const { id } = await createUser('lookup@example.test');

      const found = await prisma.user.findUnique({ where: { email: 'LOOKUP@example.test' } });

      expect(found?.id).toBe(id);
    });

    it('rejects a blank email', async () => {
      await expect(createUser('   ')).rejects.toThrow(/ck_users_email_not_blank/);
    });

    it('rejects an empty password hash', async () => {
      await expect(
        prisma.user.create({ data: { email: 'nohash@example.test', passwordHash: '' } }),
      ).rejects.toThrow(/ck_users_password_hash_not_blank/);
    });

    it('rejects a negative failed login count', async () => {
      const { id } = await createUser('counter@example.test');

      await expect(
        prisma.user.update({ where: { id }, data: { failedLoginCount: -1 } }),
      ).rejects.toThrow(/ck_users_failed_login_count_nonnegative/);
    });

    it('rejects a negative token version', async () => {
      const { id } = await createUser('version@example.test');

      await expect(
        prisma.user.update({ where: { id }, data: { tokenVersion: -1 } }),
      ).rejects.toThrow(/ck_users_token_version_nonnegative/);
    });
  });

  describe('roles and assignments', () => {
    it('rejects a duplicate role code', async () => {
      await prisma.role.create({ data: { code: 'auditor', name: 'Auditor' } });

      await expect(
        prisma.role.create({ data: { code: 'auditor', name: 'Second Auditor' } }),
      ).rejects.toMatchObject({ code: 'P2002' });
    });

    it('rejects assigning the same role to a user twice', async () => {
      const user = await createUser('roles@example.test');
      const role = await prisma.role.create({ data: { code: 'auditor', name: 'Auditor' } });
      await prisma.userRole.create({ data: { userId: user.id, roleId: role.id } });

      await expect(
        prisma.userRole.create({ data: { userId: user.id, roleId: role.id } }),
      ).rejects.toMatchObject({ code: 'P2002' });
    });

    it('rejects assigning a role that does not exist', async () => {
      const user = await createUser('ghost-role@example.test');

      await expect(
        prisma.userRole.create({
          data: { userId: user.id, roleId: '00000000-0000-4000-8000-000000000000' },
        }),
      ).rejects.toMatchObject({ code: 'P2003' });
    });

    it('refuses to delete a role that is still assigned', async () => {
      const user = await createUser('held-role@example.test');
      const role = await prisma.role.create({ data: { code: 'auditor', name: 'Auditor' } });
      await prisma.userRole.create({ data: { userId: user.id, roleId: role.id } });

      await expect(prisma.role.delete({ where: { id: role.id } })).rejects.toMatchObject({
        code: 'P2003',
      });
    });
  });

  describe('employees', () => {
    it('rejects an employee who is their own reporting manager', async () => {
      const employee = await prisma.employee.create({
        data: { employeeCode: 'E-001', fullName: 'Test Person', email: 'e1@example.test' },
      });

      await expect(
        prisma.employee.update({
          where: { id: employee.id },
          data: { reportingManagerId: employee.id },
        }),
      ).rejects.toThrow(/ck_employees_not_own_manager/);
    });

    it('rejects linking two employees to the same user account', async () => {
      const user = await createUser('shared@example.test');
      await prisma.employee.create({
        data: {
          employeeCode: 'E-001',
          fullName: 'First Person',
          email: 'first@example.test',
          userId: user.id,
        },
      });

      await expect(
        prisma.employee.create({
          data: {
            employeeCode: 'E-002',
            fullName: 'Second Person',
            email: 'second@example.test',
            userId: user.id,
          },
        }),
      ).rejects.toMatchObject({ code: 'P2002' });
    });

    it('rejects a duplicate employee code', async () => {
      await prisma.employee.create({
        data: { employeeCode: 'E-001', fullName: 'First Person', email: 'first@example.test' },
      });

      await expect(
        prisma.employee.create({
          data: { employeeCode: 'E-001', fullName: 'Second Person', email: 'second@example.test' },
        }),
      ).rejects.toMatchObject({ code: 'P2002' });
    });

    it('refuses to delete a department that still has employees', async () => {
      const department = await prisma.department.create({ data: { code: 'IT', name: 'IT' } });
      await prisma.employee.create({
        data: {
          employeeCode: 'E-001',
          fullName: 'Test Person',
          email: 'dept@example.test',
          departmentId: department.id,
        },
      });

      await expect(
        prisma.department.delete({ where: { id: department.id } }),
      ).rejects.toMatchObject({ code: 'P2003' });
    });
  });

  describe('refresh tokens', () => {
    it('rejects a duplicate token hash', async () => {
      const user = await createUser('tokens@example.test');
      const data = {
        userId: user.id,
        tokenHash: 'a'.repeat(64),
        familyId: '11111111-1111-4111-8111-111111111111',
        expiresAt: new Date(Date.now() + 60_000),
      };
      await prisma.refreshToken.create({ data });

      await expect(prisma.refreshToken.create({ data })).rejects.toMatchObject({ code: 'P2002' });
    });

    it('rejects a token that expires before it was created', async () => {
      const user = await createUser('expired@example.test');

      await expect(
        prisma.refreshToken.create({
          data: {
            userId: user.id,
            tokenHash: 'b'.repeat(64),
            familyId: '22222222-2222-4222-8222-222222222222',
            expiresAt: new Date(Date.now() - 60_000),
          },
        }),
      ).rejects.toThrow(/ck_refresh_tokens_expires_after_created/);
    });
  });

  describe('audit log', () => {
    async function createAuditLog(actorId?: string): Promise<{ id: string }> {
      return prisma.auditLog.create({
        data: { actorId, action: 'test.action', entityType: 'test', outcome: 'SUCCESS' },
        select: { id: true },
      });
    }

    it('accepts an entry with no actor, for system actions', async () => {
      const { id } = await createAuditLog();

      await expect(prisma.auditLog.findUnique({ where: { id } })).resolves.toMatchObject({
        actorId: null,
        outcome: 'SUCCESS',
      });
    });

    it('refuses to update an existing entry', async () => {
      const { id } = await createAuditLog();

      await expect(
        prisma.auditLog.update({ where: { id }, data: { action: 'tampered' } }),
      ).rejects.toThrow(/append-only/);
    });

    it('refuses to delete an existing entry', async () => {
      const { id } = await createAuditLog();

      await expect(prisma.auditLog.delete({ where: { id } })).rejects.toThrow(/append-only/);
      await expect(prisma.auditLog.count()).resolves.toBe(1);
    });

    it('refuses to delete a user who appears in the audit log', async () => {
      const user = await createUser('actor@example.test');
      await createAuditLog(user.id);

      await expect(prisma.user.delete({ where: { id: user.id } })).rejects.toMatchObject({
        code: 'P2003',
      });
    });
  });
});
