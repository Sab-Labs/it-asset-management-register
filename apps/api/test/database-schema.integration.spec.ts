import type { Prisma, PrismaClient } from '../src/generated/prisma/client';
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

  describe('organization settings', () => {
    const DEFAULTS = {
      id: 1,
      name: 'My Organization',
      currency: 'USD',
      timeZone: 'UTC',
      assetTagPrefix: 'AST',
      allocationApprovalEnabled: false,
      warrantyReminderDays: [90, 60, 30, 0],
    };

    async function setColumn(data: Prisma.OrganizationSettingsUpdateInput): Promise<void> {
      await prisma.organizationSettings.update({ where: { id: 1 }, data });
    }

    it('starts with exactly one row holding the agreed defaults', async () => {
      const rows = await prisma.organizationSettings.findMany();

      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject(DEFAULTS);
    });

    it('rejects a second row with another id', async () => {
      await expect(
        prisma.$executeRaw`INSERT INTO organization_settings (id) VALUES (2)`,
      ).rejects.toThrow(/ck_organization_settings_singleton/);
    });

    it('rejects a second row with the same id', async () => {
      await expect(
        prisma.$executeRaw`INSERT INTO organization_settings DEFAULT VALUES`,
      ).rejects.toThrow(/pk_organization_settings/);
    });

    it('rejects a blank name', async () => {
      await expect(setColumn({ name: '   ' })).rejects.toThrow(
        /ck_organization_settings_name_not_blank/,
      );
    });

    it('rejects a name longer than 200 characters', async () => {
      await expect(setColumn({ name: 'N'.repeat(201) })).rejects.toThrow();
    });

    it.each(['usd', 'US', 'USDX', 'U1D'])('rejects the currency %p', async (currency) => {
      await expect(setColumn({ currency })).rejects.toThrow(
        /ck_organization_settings_currency_format|too long|value too long/i,
      );
    });

    it.each(['ab', 'A-B', '', 'ABCDEFGHIJK'])('rejects the tag prefix %p', async (prefix) => {
      await expect(setColumn({ assetTagPrefix: prefix })).rejects.toThrow(
        /ck_organization_settings_asset_tag_prefix_format|too long/i,
      );
    });

    it('rejects a blank time zone', async () => {
      await expect(setColumn({ timeZone: '' })).rejects.toThrow(
        /ck_organization_settings_time_zone_not_blank/,
      );
    });

    it.each([
      ['no days', []],
      ['seven days', [1, 2, 3, 4, 5, 6, 7]],
      ['a negative day', [-1]],
      ['a day over a year', [366]],
    ])('rejects reminder days with %s', async (_label, days) => {
      await expect(setColumn({ warrantyReminderDays: days })).rejects.toThrow(
        /ck_organization_settings_warranty_reminder_days/,
      );
    });

    it('rejects a null reminder day', async () => {
      await expect(
        prisma.$executeRaw`UPDATE organization_settings SET warranty_reminder_days = '{30,NULL}'`,
      ).rejects.toThrow(/ck_organization_settings_warranty_reminder_days/);
    });

    it.each([[[0]], [[365]], [[365, 180, 90, 60, 30, 0]]])(
      'accepts the boundary reminder days %p',
      async (days) => {
        await setColumn({ warrantyReminderDays: days });

        const row = await prisma.organizationSettings.findUniqueOrThrow({ where: { id: 1 } });
        expect(row.warrantyReminderDays).toEqual(days);
      },
    );

    it('rolls back a settings change when a later step in the transaction fails', async () => {
      await expect(
        prisma.$transaction(async (transaction) => {
          await transaction.organizationSettings.update({
            where: { id: 1 },
            data: { assetTagPrefix: 'ROLL' },
          });
          // An audit row for an actor that does not exist violates its foreign key.
          await transaction.auditLog.create({
            data: {
              actorId: '00000000-0000-4000-8000-000000000000',
              action: 'settings.update',
              entityType: 'organization_settings',
              outcome: 'SUCCESS',
            },
          });
        }),
      ).rejects.toMatchObject({ code: 'P2003' });

      const row = await prisma.organizationSettings.findUniqueOrThrow({ where: { id: 1 } });
      expect(row.assetTagPrefix).toBe('AST');
      expect(await prisma.auditLog.count({ where: { action: 'settings.update' } })).toBe(0);
    });
  });

  describe('assets', () => {
    let categoryId: string;
    let creatorId: string;

    beforeEach(async () => {
      creatorId = (await createUser('creator@example.test')).id;
      categoryId = (
        await prisma.assetCategory.create({
          data: { code: 'LAPTOP', name: 'Laptop' },
          select: { id: true },
        })
      ).id;
    });

    function createAsset(data: Partial<Prisma.AssetUncheckedCreateInput> = {}) {
      return prisma.asset.create({
        data: {
          assetTag: `AST-LAPTOP-${String(Math.random()).slice(2, 8)}`,
          name: 'Synthetic laptop',
          categoryId,
          createdById: creatorId,
          condition: 'NEW',
          ...data,
        },
        select: { id: true },
      });
    }

    it('rejects a second asset with the same tag', async () => {
      await createAsset({ assetTag: 'AST-LAPTOP-000001' });
      await expect(createAsset({ assetTag: 'AST-LAPTOP-000001' })).rejects.toThrow(
        /uq_assets_asset_tag|Unique constraint/,
      );
    });

    it('rejects serial numbers that differ only in case', async () => {
      await createAsset({ serialNumber: 'abc-1' });
      await expect(createAsset({ serialNumber: 'ABC-1' })).rejects.toThrow(
        /uq_assets_serial_number_upper/,
      );
    });

    it('accepts many assets without a serial number', async () => {
      await createAsset();
      await createAsset({ serialNumber: null });
      expect(await prisma.asset.count()).toBe(2);
    });

    it('defaults a new asset to available with no custom values', async () => {
      const { id } = await createAsset();
      const asset = await prisma.asset.findUniqueOrThrow({ where: { id } });
      expect(asset).toMatchObject({ status: 'AVAILABLE', customValues: {} });
    });

    it('rejects a negative purchase cost and accepts zero', async () => {
      await expect(createAsset({ purchaseCost: '-0.01' })).rejects.toThrow(
        /ck_assets_purchase_cost_nonnegative/,
      );
      await createAsset({ purchaseCost: '0' });
    });

    it('rejects a warranty that ends before it starts, and accepts the same day', async () => {
      await expect(
        createAsset({
          warrantyStartDate: new Date('2027-01-02'),
          warrantyEndDate: new Date('2027-01-01'),
        }),
      ).rejects.toThrow(/ck_assets_warranty_dates/);
      await createAsset({
        warrantyStartDate: new Date('2027-01-01'),
        warrantyEndDate: new Date('2027-01-01'),
      });
    });

    it.each([
      ['a blank name', { name: '  ' }, /ck_assets_name_not_blank/],
      ['a blank tag', { assetTag: ' ' }, /ck_assets_asset_tag_not_blank/],
      ['custom values that are a list', { customValues: [] }, /ck_assets_custom_values_object/],
    ])('rejects %s', async (_label, data, constraint) => {
      await expect(createAsset(data)).rejects.toThrow(constraint);
    });

    it.each([
      ['category', { categoryId: '00000000-0000-4000-8000-000000000000' }],
      ['creator', { createdById: '00000000-0000-4000-8000-000000000000' }],
      ['location', { locationId: '00000000-0000-4000-8000-000000000000' }],
      ['department', { departmentId: '00000000-0000-4000-8000-000000000000' }],
    ])('rejects an unknown %s', async (_label, data) => {
      await expect(createAsset(data)).rejects.toMatchObject({ code: 'P2003' });
    });

    it('keeps a category that assets use from being deleted', async () => {
      await createAsset();
      await expect(prisma.assetCategory.delete({ where: { id: categoryId } })).rejects.toThrow();
    });

    it('rejects a lifecycle event for an unknown asset', async () => {
      await expect(
        prisma.assetLifecycleEvent.create({
          data: {
            assetId: '00000000-0000-4000-8000-000000000000',
            toStatus: 'AVAILABLE',
            actorId: creatorId,
          },
        }),
      ).rejects.toMatchObject({ code: 'P2003' });
    });

    it('rejects a tag counter below 1', async () => {
      await expect(
        prisma.assetTagSequence.create({ data: { categoryId, lastValue: 0 } }),
      ).rejects.toThrow(/ck_asset_tag_sequences_last_value_positive/);
    });

    it('rolls back the asset and its lifecycle row together', async () => {
      await expect(
        prisma.$transaction(async (transaction) => {
          const asset = await transaction.asset.create({
            data: {
              assetTag: 'AST-LAPTOP-000009',
              name: 'Rolled back',
              categoryId,
              createdById: creatorId,
              condition: 'NEW',
            },
            select: { id: true },
          });
          await transaction.assetLifecycleEvent.create({
            data: { assetId: asset.id, toStatus: 'AVAILABLE', actorId: creatorId },
          });
          await transaction.auditLog.create({
            data: {
              actorId: '00000000-0000-4000-8000-000000000000',
              action: 'asset.create',
              entityType: 'asset',
              outcome: 'SUCCESS',
            },
          });
        }),
      ).rejects.toMatchObject({ code: 'P2003' });

      expect(await prisma.asset.count()).toBe(0);
      expect(await prisma.assetLifecycleEvent.count()).toBe(0);
    });

    describe('asset documents', () => {
      let assetId: string;

      beforeEach(async () => {
        assetId = (await createAsset()).id;
      });

      function createDocument(data: Partial<Prisma.AssetDocumentUncheckedCreateInput> = {}) {
        return prisma.assetDocument.create({
          data: {
            assetId,
            kind: 'INVOICE',
            name: 'Invoice.pdf',
            storageName: crypto.randomUUID(),
            contentType: 'application/pdf',
            sizeBytes: 100,
            sha256: 'a'.repeat(64),
            uploadedById: creatorId,
            ...data,
          },
          select: { id: true },
        });
      }

      it('starts quarantined and current', async () => {
        const { id } = await createDocument();
        const document = await prisma.assetDocument.findUniqueOrThrow({ where: { id } });
        expect(document).toMatchObject({ scanStatus: 'QUARANTINED', removedAt: null });
      });

      it('rejects a document for an unknown asset', async () => {
        await expect(createDocument({ assetId: crypto.randomUUID() })).rejects.toThrow(
          /fk_asset_documents_asset_id|Foreign key/,
        );
      });

      it('rejects a reused storage name', async () => {
        const storageName = crypto.randomUUID();
        await createDocument({ storageName });
        await expect(createDocument({ storageName })).rejects.toThrow(
          /uq_asset_documents_storage_name|Unique constraint/,
        );
      });

      it('accepts 1 byte and 10 MB, and rejects 0 bytes and 10 MB + 1', async () => {
        await createDocument({ sizeBytes: 1 });
        await createDocument({ sizeBytes: 10 * 1024 * 1024 });
        await expect(createDocument({ sizeBytes: 0 })).rejects.toThrow(
          /ck_asset_documents_size_bytes/,
        );
        await expect(createDocument({ sizeBytes: 10 * 1024 * 1024 + 1 })).rejects.toThrow(
          /ck_asset_documents_size_bytes/,
        );
      });

      it('rejects a content type outside the allow-list', async () => {
        await expect(createDocument({ contentType: 'image/svg+xml' })).rejects.toThrow(
          /ck_asset_documents_content_type/,
        );
      });

      it('rejects a PDF as an image', async () => {
        await createDocument({ kind: 'IMAGE', contentType: 'image/png' });
        await expect(createDocument({ kind: 'IMAGE' })).rejects.toThrow(
          /ck_asset_documents_image_kind/,
        );
      });

      it('rejects a blank name and a malformed checksum', async () => {
        await expect(createDocument({ name: '  ' })).rejects.toThrow(
          /ck_asset_documents_name_not_blank/,
        );
        await expect(createDocument({ sha256: 'xyz' })).rejects.toThrow(
          /ck_asset_documents_sha256_format/,
        );
      });

      it('needs the removal time and remover together', async () => {
        await expect(createDocument({ removedAt: new Date() })).rejects.toThrow(
          /ck_asset_documents_removal/,
        );
        await expect(createDocument({ removedById: creatorId })).rejects.toThrow(
          /ck_asset_documents_removal/,
        );
        await createDocument({ removedAt: new Date(), removedById: creatorId });
      });
    });

    describe('asset assignments', () => {
      let assetId: string;
      let employeeId: string;

      beforeEach(async () => {
        assetId = (await createAsset()).id;
        employeeId = (
          await prisma.employee.create({
            data: { employeeCode: 'E-DB', fullName: 'Synthetic holder', email: 'db@example.test' },
            select: { id: true },
          })
        ).id;
      });

      function createAssignment(data: Partial<Prisma.AssetAssignmentUncheckedCreateInput> = {}) {
        return prisma.assetAssignment.create({
          data: {
            assetId,
            employeeId,
            status: 'PENDING_ACKNOWLEDGEMENT',
            allocatedOn: new Date('2026-12-01'),
            conditionAtAllocation: 'GOOD',
            allocatedById: creatorId,
            ...data,
          },
          select: { id: true },
        });
      }

      it('rejects an unknown asset, employee or allocator (ALC-D01)', async () => {
        await expect(createAssignment({ assetId: crypto.randomUUID() })).rejects.toThrow(
          /fk_asset_assignments_asset_id|Foreign key/,
        );
        await expect(createAssignment({ employeeId: crypto.randomUUID() })).rejects.toThrow(
          /fk_asset_assignments_employee_id|Foreign key/,
        );
        await expect(createAssignment({ allocatedById: crypto.randomUUID() })).rejects.toThrow(
          /fk_asset_assignments_allocated_by_id|Foreign key/,
        );
      });

      it('allows one open assignment per asset (ALC-D02, BR-14)', async () => {
        await createAssignment();
        for (const status of ['PENDING_APPROVAL', 'PENDING_ACKNOWLEDGEMENT'] as const) {
          await expect(createAssignment({ status })).rejects.toThrow(
            /uq_asset_assignments_open_asset|Unique constraint/,
          );
        }
        await expect(
          createAssignment({ status: 'ACTIVE', acknowledgedAt: new Date() }),
        ).rejects.toThrow(/uq_asset_assignments_open_asset|Unique constraint/);
      });

      it('lets closed assignments sit beside an open one (ALC-D03)', async () => {
        await createAssignment({
          status: 'CANCELLED',
          cancelledAt: new Date(),
          cancelledById: creatorId,
          cancelReason: 'Synthetic',
        });
        await createAssignment({
          status: 'REJECTED',
          decidedAt: new Date(),
          decidedById: creatorId,
          decisionReason: 'Synthetic',
        });
        await createAssignment();
        expect(await prisma.assetAssignment.count({ where: { assetId } })).toBe(3);
      });

      it('needs the decision fields together, and a reason to reject (ALC-D04)', async () => {
        await expect(createAssignment({ decidedAt: new Date() })).rejects.toThrow(
          /ck_asset_assignments_decision/,
        );
        await expect(createAssignment({ decisionReason: 'Why' })).rejects.toThrow(
          /ck_asset_assignments_decision/,
        );
        await expect(
          createAssignment({ status: 'REJECTED', decidedAt: new Date(), decidedById: creatorId }),
        ).rejects.toThrow(/ck_asset_assignments_decision/);
      });

      it('needs the cancellation fields together and only when cancelled (ALC-D05)', async () => {
        await expect(
          createAssignment({
            cancelledAt: new Date(),
            cancelledById: creatorId,
            cancelReason: 'x',
          }),
        ).rejects.toThrow(/ck_asset_assignments_cancellation/);
        await expect(
          createAssignment({
            status: 'CANCELLED',
            cancelledAt: new Date(),
            cancelledById: creatorId,
          }),
        ).rejects.toThrow(/ck_asset_assignments_cancellation/);
        await expect(createAssignment({ status: 'CANCELLED' })).rejects.toThrow(
          /ck_asset_assignments_cancellation/,
        );
      });

      it('has an acknowledgement time exactly when active or returned (ALC-D06)', async () => {
        await expect(createAssignment({ status: 'ACTIVE' })).rejects.toThrow(
          /ck_asset_assignments_acknowledgement/,
        );
        await expect(createAssignment({ acknowledgedAt: new Date() })).rejects.toThrow(
          /ck_asset_assignments_acknowledgement/,
        );
        await createAssignment({ status: 'RETURNED', acknowledgedAt: new Date() });
      });

      it('rejects blank remarks and reasons (ALC-D07)', async () => {
        await expect(createAssignment({ remarks: ' ' })).rejects.toThrow(
          /ck_asset_assignments_text_not_blank/,
        );
        await expect(
          createAssignment({
            status: 'CANCELLED',
            cancelledAt: new Date(),
            cancelledById: creatorId,
            cancelReason: '  ',
          }),
        ).rejects.toThrow(/ck_asset_assignments_text_not_blank/);
      });
    });

    describe('asset returns', () => {
      let assignmentId: string;

      beforeEach(async () => {
        const asset = await createAsset();
        const employee = await prisma.employee.create({
          data: { employeeCode: 'E-RET', fullName: 'Synthetic holder', email: 'ret@example.test' },
          select: { id: true },
        });
        assignmentId = (
          await prisma.assetAssignment.create({
            data: {
              assetId: asset.id,
              employeeId: employee.id,
              status: 'RETURNED',
              allocatedOn: new Date('2026-12-01'),
              conditionAtAllocation: 'GOOD',
              allocatedById: creatorId,
              acknowledgedAt: new Date(),
            },
            select: { id: true },
          })
        ).id;
      });

      function createReturn(data: Partial<Prisma.AssetReturnUncheckedCreateInput> = {}) {
        return prisma.assetReturn.create({
          data: {
            assignmentId,
            status: 'PENDING_INSPECTION',
            returnedOn: new Date('2026-12-05'),
            conditionAtReturn: 'GOOD',
            processedById: creatorId,
            ...data,
          },
          select: { id: true },
        });
      }

      const inspected = {
        status: 'COMPLETED',
        inspectionOutcome: 'AVAILABLE',
        inspectionCondition: 'GOOD',
        inspectedAt: new Date(),
      } as const;

      it('rejects an unknown assignment, processor or inspector (RET-D01)', async () => {
        await expect(createReturn({ assignmentId: crypto.randomUUID() })).rejects.toThrow(
          /fk_asset_returns_assignment_id|Foreign key/,
        );
        await expect(createReturn({ processedById: crypto.randomUUID() })).rejects.toThrow(
          /fk_asset_returns_processed_by_id|Foreign key/,
        );
        await expect(
          createReturn({ ...inspected, inspectedById: crypto.randomUUID() }),
        ).rejects.toThrow(/fk_asset_returns_inspected_by_id|Foreign key/);
      });

      it('accepts a return closed by retirement (RTR-D05, RTR-1)', async () => {
        await createReturn({
          ...inspected,
          inspectionOutcome: 'RETIRED',
          inspectedById: creatorId,
        });
      });

      it('allows one return per assignment (RET-D02, T87)', async () => {
        await createReturn();
        await expect(createReturn()).rejects.toThrow(
          /uq_asset_returns_assignment_id|Unique constraint/,
        );
      });

      it('keeps the inspection fields together and tied to completion (RET-D03)', async () => {
        await expect(createReturn({ status: 'COMPLETED' })).rejects.toThrow(
          /ck_asset_returns_inspection/,
        );
        await expect(
          createReturn({ inspectedAt: new Date(), inspectedById: creatorId }),
        ).rejects.toThrow(/ck_asset_returns_inspection/);
        await expect(
          createReturn({ ...inspected, inspectionCondition: undefined, inspectedById: creatorId }),
        ).rejects.toThrow(/ck_asset_returns_inspection/);
        await expect(createReturn({ inspectionNotes: 'Too early' })).rejects.toThrow(
          /ck_asset_returns_inspection/,
        );
        await expect(
          createReturn({ ...inspected, inspectionOutcome: 'LOST', inspectedById: creatorId }),
        ).rejects.toThrow(/ck_asset_returns_inspection/);
        await createReturn({ ...inspected, inspectedById: creatorId });
      });

      it('rejects blank text (RET-D04)', async () => {
        for (const field of ['missingItems', 'damageNotes', 'remarks'] as const) {
          await expect(createReturn({ [field]: '  ' })).rejects.toThrow(
            /ck_asset_returns_text_not_blank/,
          );
        }
        await expect(
          createReturn({ ...inspected, inspectedById: creatorId, inspectionNotes: ' ' }),
        ).rejects.toThrow(/ck_asset_returns_text_not_blank/);
      });
    });

    describe('asset transfers', () => {
      let assetId: string;
      let fromAssignmentId: string;
      let sender: string;
      let receiver: string;
      let departmentId: string;
      let locationId: string;

      beforeEach(async () => {
        assetId = (await createAsset()).id;
        const employee = (code: string) =>
          prisma.employee.create({
            data: { employeeCode: code, fullName: 'Synthetic', email: `${code}@example.test` },
            select: { id: true },
          });
        sender = (await employee('E-SEND')).id;
        receiver = (await employee('E-RECV')).id;
        departmentId = (
          await prisma.department.create({ data: { code: 'TRF', name: 'Transfers' } })
        ).id;
        locationId = (await prisma.location.create({ data: { code: 'HQ', name: 'Head office' } }))
          .id;
        fromAssignmentId = (
          await prisma.assetAssignment.create({
            data: {
              assetId,
              employeeId: sender,
              status: 'ACTIVE',
              allocatedOn: new Date('2026-12-01'),
              conditionAtAllocation: 'GOOD',
              allocatedById: creatorId,
              acknowledgedAt: new Date(),
            },
            select: { id: true },
          })
        ).id;
      });

      function createTransfer(data: Partial<Prisma.AssetTransferUncheckedCreateInput> = {}) {
        return prisma.assetTransfer.create({
          data: {
            assetId,
            kind: 'EMPLOYEE',
            status: 'PENDING_ACKNOWLEDGEMENT',
            transferDate: new Date('2026-12-05'),
            reason: 'Synthetic reason',
            fromAssignmentId,
            fromEmployeeId: sender,
            toEmployeeId: receiver,
            requestedById: creatorId,
            ...data,
          },
          select: { id: true },
        });
      }

      it('rejects unknown references (TRF-D01)', async () => {
        await expect(createTransfer({ assetId: crypto.randomUUID() })).rejects.toThrow(
          /fk_asset_transfers_asset_id|Foreign key/,
        );
        await expect(createTransfer({ toEmployeeId: crypto.randomUUID() })).rejects.toThrow(
          /fk_asset_transfers_to_employee_id|Foreign key/,
        );
        await expect(createTransfer({ requestedById: crypto.randomUUID() })).rejects.toThrow(
          /fk_asset_transfers_requested_by_id|Foreign key/,
        );
        await expect(createTransfer({ fromAssignmentId: crypto.randomUUID() })).rejects.toThrow(
          /fk_asset_transfers_from_assignment_id|Foreign key/,
        );
      });

      it('allows one open transfer per asset (TRF-D02, T91)', async () => {
        await createTransfer();
        await expect(createTransfer({ status: 'PENDING_APPROVAL' })).rejects.toThrow(
          /uq_asset_transfers_open_asset|Unique constraint/,
        );
        await createTransfer({
          status: 'CANCELLED',
          cancelledAt: new Date(),
          cancelledById: creatorId,
          cancelReason: 'Synthetic',
        });
      });

      it('keeps the target consistent with the kind (TRF-D03)', async () => {
        await expect(createTransfer({ toEmployeeId: null })).rejects.toThrow(
          /ck_asset_transfers_target/,
        );
        await expect(createTransfer({ toLocationId: locationId })).rejects.toThrow(
          /ck_asset_transfers_target/,
        );
        const unheld = {
          fromAssignmentId: null,
          fromEmployeeId: null,
          toEmployeeId: null,
          status: 'COMPLETED',
          completedAt: new Date(),
        } as const;
        await expect(createTransfer({ ...unheld, kind: 'DEPARTMENT' })).rejects.toThrow(
          /ck_asset_transfers_target/,
        );
        await expect(
          createTransfer({
            ...unheld,
            kind: 'LOCATION',
            toLocationId: locationId,
            toDepartmentId: departmentId,
          }),
        ).rejects.toThrow(/ck_asset_transfers_target/);
        await createTransfer({ ...unheld, kind: 'DEPARTMENT', toDepartmentId: departmentId });
        await createTransfer({ ...unheld, kind: 'LOCATION', toLocationId: locationId });
      });

      it('ties completion, decision and cancellation fields to the status (TRF-D04)', async () => {
        await expect(createTransfer({ status: 'COMPLETED' })).rejects.toThrow(
          /ck_asset_transfers_completion/,
        );
        await expect(createTransfer({ completedAt: new Date() })).rejects.toThrow(
          /ck_asset_transfers_completion/,
        );
        await expect(createTransfer({ decidedAt: new Date() })).rejects.toThrow(
          /ck_asset_transfers_decision/,
        );
        await expect(
          createTransfer({ status: 'REJECTED', decidedAt: new Date(), decidedById: creatorId }),
        ).rejects.toThrow(/ck_asset_transfers_decision/);
        await expect(createTransfer({ status: 'CANCELLED' })).rejects.toThrow(
          /ck_asset_transfers_cancellation/,
        );
        await expect(
          createTransfer({ cancelledAt: new Date(), cancelledById: creatorId, cancelReason: 'x' }),
        ).rejects.toThrow(/ck_asset_transfers_cancellation/);
      });

      it('rejects blank text (TRF-D05)', async () => {
        await expect(createTransfer({ reason: '  ' })).rejects.toThrow(
          /ck_asset_transfers_text_not_blank/,
        );
        await expect(
          createTransfer({
            status: 'REJECTED',
            decidedAt: new Date(),
            decidedById: creatorId,
            decisionReason: ' ',
          }),
        ).rejects.toThrow(/ck_asset_transfers_text_not_blank/);
      });

      it('lets an assignment end as transferred, acknowledged (TRF-D06)', async () => {
        await prisma.assetAssignment.update({
          where: { id: fromAssignmentId },
          data: { status: 'TRANSFERRED' },
        });
        await expect(
          prisma.assetAssignment.update({
            where: { id: fromAssignmentId },
            data: { acknowledgedAt: null },
          }),
        ).rejects.toThrow(/ck_asset_assignments_acknowledgement/);
      });
    });

    describe('AMC contracts and warranty fields (M8)', () => {
      let assetId: string;

      beforeEach(async () => {
        assetId = (await createAsset()).id;
      });

      function createContract(data: Partial<Prisma.AssetAmcContractUncheckedCreateInput> = {}) {
        return prisma.assetAmcContract.create({
          data: {
            assetId,
            vendor: 'Synthetic Service Co',
            contractReference: 'AMC-1',
            startDate: new Date('2026-01-01'),
            endDate: new Date('2026-12-31'),
            createdById: creatorId,
            ...data,
          },
          select: { id: true },
        });
      }

      it('rejects a contract for an unknown asset or creator (WAR-D01)', async () => {
        await expect(createContract({ assetId: crypto.randomUUID() })).rejects.toThrow(
          /fk_asset_amc_contracts_asset|Foreign key/,
        );
        await expect(createContract({ createdById: crypto.randomUUID() })).rejects.toThrow(
          /fk_asset_amc_contracts_created_by|Foreign key/,
        );
      });

      it('rejects an end before the start, and accepts a same-day contract (WAR-D02, WAR-D05)', async () => {
        await expect(
          createContract({ startDate: new Date('2026-02-01'), endDate: new Date('2026-01-31') }),
        ).rejects.toThrow(/ck_asset_amc_contracts_dates/);
        await expect(
          createContract({ startDate: new Date('2026-02-01'), endDate: new Date('2026-02-01') }),
        ).resolves.toEqual({ id: expect.any(String) as string });
      });

      it('rejects a negative cost (WAR-D03)', async () => {
        await expect(createContract({ cost: '-0.01' })).rejects.toThrow(
          /ck_asset_amc_contracts_cost/,
        );
      });

      it('rejects a blank vendor or reference (WAR-D04)', async () => {
        await expect(createContract({ vendor: '  ' })).rejects.toThrow(
          /ck_asset_amc_contracts_text/,
        );
        await expect(createContract({ contractReference: '' })).rejects.toThrow(
          /ck_asset_amc_contracts_text/,
        );
      });

      it('stores an optional warranty provider and reference on the asset (WAR-D06)', async () => {
        const stored = await prisma.asset.update({
          where: { id: assetId },
          data: { warrantyProvider: 'Synthetic Warranty Ltd', warrantyReference: 'W-1' },
          select: { warrantyProvider: true, warrantyReference: true },
        });
        expect(stored).toEqual({
          warrantyProvider: 'Synthetic Warranty Ltd',
          warrantyReference: 'W-1',
        });
        const cleared = await prisma.asset.update({
          where: { id: assetId },
          data: { warrantyProvider: null, warrantyReference: null },
          select: { warrantyProvider: true, warrantyReference: true },
        });
        expect(cleared).toEqual({ warrantyProvider: null, warrantyReference: null });
      });
    });

    describe('maintenance requests (M9)', () => {
      let assetId: string;

      beforeEach(async () => {
        assetId = (await createAsset()).id;
      });

      function createRequest(
        data: Partial<Prisma.AssetMaintenanceRequestUncheckedCreateInput> = {},
      ) {
        return prisma.assetMaintenanceRequest.create({
          data: {
            assetId,
            issueDescription: 'Screen flickers',
            priority: 'HIGH',
            status: 'OPEN',
            raisedById: creatorId,
            ...data,
          },
          select: { id: true },
        });
      }

      const started = {
        status: 'IN_PROGRESS',
        startDate: new Date('2026-12-01'),
        priorAssetStatus: 'AVAILABLE',
      } as const;

      it('rejects unknown assets, requesters, technicians and event actors (MNR-D01)', async () => {
        await expect(createRequest({ assetId: crypto.randomUUID() })).rejects.toThrow(
          /fk_asset_maintenance_requests_asset|Foreign key/,
        );
        await expect(createRequest({ raisedById: crypto.randomUUID() })).rejects.toThrow(
          /fk_asset_maintenance_requests_raised_by|Foreign key/,
        );
        await expect(
          createRequest({ status: 'ASSIGNED', assignedToId: crypto.randomUUID() }),
        ).rejects.toThrow(/fk_asset_maintenance_requests_assigned_to|Foreign key/);
        const request = await createRequest();
        await expect(
          prisma.assetMaintenanceEvent.create({
            data: { requestId: request.id, toStatus: 'OPEN', actorId: crypto.randomUUID() },
          }),
        ).rejects.toThrow(/fk_asset_maintenance_events_actor|Foreign key/);
      });

      it('allows one open request per asset, and another after it closes (MNR-D02, MNT-4)', async () => {
        const first = await createRequest();
        await expect(createRequest()).rejects.toThrow(
          /uq_asset_maintenance_requests_open_asset|Unique constraint/,
        );
        await prisma.assetMaintenanceRequest.update({
          where: { id: first.id },
          data: { status: 'CANCELLED', cancelReason: 'Duplicate' },
        });
        await expect(createRequest()).resolves.toEqual({ id: expect.any(String) as string });
      });

      it('rejects a negative repair cost (MNR-D03)', async () => {
        await expect(createRequest({ repairCost: '-0.01' })).rejects.toThrow(
          /ck_asset_maintenance_requests_cost/,
        );
      });

      it('rejects a completion before the start (MNR-D04)', async () => {
        await expect(
          createRequest({
            ...started,
            assignedToId: creatorId,
            status: 'COMPLETED',
            resolutionNotes: 'Fixed',
            completionDate: new Date('2026-11-30'),
          }),
        ).rejects.toThrow(/ck_asset_maintenance_requests_dates/);
      });

      it('rejects a completed request without a date or notes (MNR-D05)', async () => {
        await expect(
          createRequest({
            ...started,
            assignedToId: creatorId,
            status: 'COMPLETED',
            resolutionNotes: 'Fixed',
          }),
        ).rejects.toThrow(/ck_asset_maintenance_requests_completion/);
        await expect(
          createRequest({
            ...started,
            assignedToId: creatorId,
            status: 'COMPLETED',
            completionDate: new Date('2026-12-02'),
          }),
        ).rejects.toThrow(/ck_asset_maintenance_requests_completion/);
      });

      it('rejects work statuses without a technician (MNR-D06)', async () => {
        await expect(createRequest({ status: 'ASSIGNED' })).rejects.toThrow(
          /ck_asset_maintenance_requests_assignee/,
        );
        await expect(createRequest({ ...started })).rejects.toThrow(
          /ck_asset_maintenance_requests_assignee/,
        );
      });

      it('rejects work in progress without a start date or prior status (MNR-D07)', async () => {
        await expect(
          createRequest({ status: 'IN_PROGRESS', assignedToId: creatorId }),
        ).rejects.toThrow(/ck_asset_maintenance_requests_started/);
        await expect(
          createRequest({ ...started, assignedToId: creatorId, priorAssetStatus: 'LOST' }),
        ).rejects.toThrow(/ck_asset_maintenance_requests_started/);
      });

      it('rejects a cancellation without a reason and blank texts (MNR-D08)', async () => {
        await expect(createRequest({ status: 'CANCELLED' })).rejects.toThrow(
          /ck_asset_maintenance_requests_text/,
        );
        await expect(createRequest({ issueDescription: '  ' })).rejects.toThrow(
          /ck_asset_maintenance_requests_text/,
        );
      });

      it('links a service report to an existing request only (MNR-D09)', async () => {
        const request = await createRequest();
        const document = (maintenanceRequestId: string) =>
          prisma.assetDocument.create({
            data: {
              assetId,
              kind: 'SERVICE_REPORT',
              name: 'Report.pdf',
              storageName: crypto.randomUUID(),
              contentType: 'application/pdf',
              sizeBytes: 10,
              sha256: 'a'.repeat(64),
              uploadedById: creatorId,
              maintenanceRequestId,
            },
            select: { id: true },
          });
        await expect(document(crypto.randomUUID())).rejects.toThrow(
          /fk_asset_documents_maintenance_request|Foreign key/,
        );
        await expect(document(request.id)).resolves.toEqual({ id: expect.any(String) as string });
      });
    });

    describe('depreciation settings (M11)', () => {
      it('keeps the residual within a purchase cost (DPR-D01, BR-38)', async () => {
        await expect(
          createAsset({ purchaseCost: '100.00', residualValue: '100.01' }),
        ).rejects.toThrow(/ck_assets_residual_value/);
        await expect(createAsset({ residualValue: '10.00' })).rejects.toThrow(
          /ck_assets_residual_value/,
        );
        await expect(
          createAsset({ purchaseCost: '100.00', residualValue: '-1.00' }),
        ).rejects.toThrow(/ck_assets_residual_value/);
        await createAsset({ purchaseCost: '100.00', residualValue: '100.00' });
        const { id } = await createAsset({ purchaseCost: '100.00', residualValue: '40.00' });
        await expect(
          prisma.asset.update({ where: { id }, data: { purchaseCost: '39.99' } }),
        ).rejects.toThrow(/ck_assets_residual_value/);
      });

      it('keeps the useful life between 1 and 50 years (DPR-D02)', async () => {
        for (const usefulLifeYears of [0, 51]) {
          await expect(createAsset({ usefulLifeYears })).rejects.toThrow(/ck_assets_useful_life/);
        }
        await createAsset({ usefulLifeYears: 1 });
        await createAsset({ usefulLifeYears: 50 });
      });

      it('keeps the category defaults in range (DPR-D03)', async () => {
        const update = (data: Prisma.AssetCategoryUpdateInput) =>
          prisma.assetCategory.update({ where: { id: categoryId }, data });
        await expect(update({ defaultUsefulLifeYears: 0 })).rejects.toThrow(
          /ck_asset_categories_default_life/,
        );
        await expect(update({ defaultResidualPercent: '-1' })).rejects.toThrow(
          /ck_asset_categories_default_residual/,
        );
        await expect(update({ defaultResidualPercent: '100.01' })).rejects.toThrow(
          /ck_asset_categories_default_residual|numeric field overflow/,
        );
        await update({ defaultUsefulLifeYears: 50, defaultResidualPercent: '100' });
      });
    });

    describe('asset retirements (M10)', () => {
      let assetId: string;

      beforeEach(async () => {
        assetId = (await createAsset()).id;
      });

      function createRetirement(data: Partial<Prisma.AssetRetirementUncheckedCreateInput> = {}) {
        return prisma.assetRetirement.create({
          data: {
            assetId,
            reason: 'End of life',
            retirementDate: new Date('2026-12-01'),
            retiredById: creatorId,
            ...data,
          },
          select: { id: true },
        });
      }

      it('allows one retirement per asset (RTR-D01, T119)', async () => {
        await createRetirement();
        await expect(createRetirement()).rejects.toThrow(
          /uq_asset_retirements_asset_id|Unique constraint/,
        );
      });

      it('refuses a disposal date before the retirement date (RTR-D02)', async () => {
        await expect(createRetirement({ disposalDate: new Date('2026-11-30') })).rejects.toThrow(
          /ck_asset_retirements_dates/,
        );
        await createRetirement({ disposalDate: new Date('2026-12-01') });
      });

      it('refuses a negative disposal value (RTR-D03)', async () => {
        await expect(createRetirement({ disposalValue: '-0.01' })).rejects.toThrow(
          /ck_asset_retirements_value/,
        );
      });

      it('refuses blank text (RTR-D04)', async () => {
        await expect(createRetirement({ reason: '   ' })).rejects.toThrow(
          /ck_asset_retirements_text/,
        );
        await expect(createRetirement({ notes: ' ' })).rejects.toThrow(/ck_asset_retirements_text/);
      });

      it('rejects an unknown asset or retiring user', async () => {
        await expect(createRetirement({ assetId: crypto.randomUUID() })).rejects.toThrow(
          /fk_asset_retirements_asset_id|Foreign key/,
        );
        await expect(createRetirement({ retiredById: crypto.randomUUID() })).rejects.toThrow(
          /fk_asset_retirements_retired_by_id|Foreign key/,
        );
      });
    });
  });

  describe('software licences (LIC-1)', () => {
    let userId: string;

    beforeEach(async () => {
      userId = (await createUser('licences@example.test')).id;
    });

    function createLicense(data: Partial<Prisma.SoftwareLicenseUncheckedCreateInput> = {}) {
      return prisma.softwareLicense.create({
        data: {
          name: 'Office Suite',
          type: 'SUBSCRIPTION',
          totalSeats: 5,
          expiryDate: new Date('2027-12-31'),
          createdById: userId,
          ...data,
        },
        select: { id: true },
      });
    }

    it('keeps total seats between 1 and 100,000', async () => {
      for (const totalSeats of [0, 100_001]) {
        await expect(createLicense({ totalSeats })).rejects.toThrow(/ck_software_licenses_seats/);
      }
      await createLicense({ totalSeats: 1 });
      await createLicense({ totalSeats: 100_000 });
    });

    it('requires an expiry for a subscription and refuses one for a perpetual licence', async () => {
      await expect(createLicense({ expiryDate: null })).rejects.toThrow(
        /ck_software_licenses_expiry/,
      );
      await expect(createLicense({ type: 'PERPETUAL' })).rejects.toThrow(
        /ck_software_licenses_expiry/,
      );
      await createLicense({ type: 'PERPETUAL', expiryDate: null });
    });

    it('refuses an expiry before the start, and accepts the same day', async () => {
      await expect(createLicense({ startDate: new Date('2028-01-01') })).rejects.toThrow(
        /ck_software_licenses_dates/,
      );
      await createLicense({ startDate: new Date('2027-12-31') });
    });

    it('refuses a negative cost and blank text', async () => {
      await expect(createLicense({ cost: '-0.01' })).rejects.toThrow(/ck_software_licenses_cost/);
      await expect(createLicense({ name: '   ' })).rejects.toThrow(/ck_software_licenses_text/);
    });

    it('allows one open seat per employee and licence, and another once released', async () => {
      const licenseId = (await createLicense()).id;
      const employeeId = (
        await prisma.employee.create({
          data: { employeeCode: 'E-1', fullName: 'Test Holder', email: 'holder@example.test' },
          select: { id: true },
        })
      ).id;
      const createSeat = (data: Partial<Prisma.SoftwareLicenseSeatUncheckedCreateInput> = {}) =>
        prisma.softwareLicenseSeat.create({
          data: { licenseId, employeeId, assignedById: userId, ...data },
          select: { id: true },
        });

      await expect(createSeat({ releasedAt: new Date() })).rejects.toThrow(
        /ck_software_license_seats_release/,
      );
      await expect(createSeat({ releasedById: userId })).rejects.toThrow(
        /ck_software_license_seats_release/,
      );
      const { id } = await createSeat();
      await expect(createSeat()).rejects.toThrow(
        /uq_software_license_seats_open|Unique constraint/,
      );
      await prisma.softwareLicenseSeat.update({
        where: { id },
        data: { releasedAt: new Date(), releasedById: userId },
      });
      await createSeat();
    });
  });
});
