import { AuditService } from '../../audit/audit.service';
import type { AuthContext, RequestOrigin } from '../../common/app-request';
import type { DatabaseClient, PrismaService } from '../../database/prisma.service';
import type { SettingsValues } from '../settings-rules';
import type { SettingsRecord, SettingsRepository } from '../settings.repository';
import { SettingsQueriesUseCase, UpdateSettingsUseCase } from './manage-settings.use-case';

const UPDATED_AT = new Date('2026-12-10T08:00:00.000Z');
const AUTH: AuthContext = {
  userId: 'admin-1',
  email: 'admin@example.test',
  roleCodes: ['super_admin'],
  permissions: new Set(['admin.settings.manage', 'settings.read']),
  mustChangePassword: false,
  employeeId: undefined,
  departmentId: undefined,
};
const ORIGIN: RequestOrigin = { ipAddress: '127.0.0.1', traceId: 'trace-1', userAgent: undefined };

const CURRENT: SettingsRecord = {
  name: 'My Organization',
  currency: 'USD',
  timeZone: 'UTC',
  assetTagPrefix: 'AST',
  allocationApprovalEnabled: false,
  warrantyReminderDays: [90, 60, 30, 0],
  updatedAt: UPDATED_AT,
};

function values(overrides: Partial<SettingsValues> = {}): SettingsValues {
  return {
    name: CURRENT.name,
    currency: CURRENT.currency,
    timeZone: CURRENT.timeZone,
    assetTagPrefix: CURRENT.assetTagPrefix,
    allocationApprovalEnabled: CURRENT.allocationApprovalEnabled,
    warrantyReminderDays: CURRENT.warrantyReminderDays,
    ...overrides,
  };
}

/** In-memory stand-ins: the transaction hands the same fake client to every step. */
function setup(stored: SettingsRecord | null = CURRENT) {
  const transaction = { name: 'transaction' };
  const repository = {
    find: jest.fn<Promise<SettingsRecord | null>, [DatabaseClient?]>().mockResolvedValue(stored),
    update: jest
      .fn<Promise<SettingsRecord | null>, [DatabaseClient, SettingsValues, Date]>()
      .mockImplementation((_database, data) =>
        Promise.resolve({ ...data, updatedAt: new Date(UPDATED_AT.getTime() + 1000) }),
      ),
    anyAssetHasCost: jest.fn<Promise<boolean>, [DatabaseClient]>().mockResolvedValue(false),
  };
  // A real audit service whose write is replaced, so no database is needed.
  const audit = new AuditService();
  const record = jest.spyOn(audit, 'record').mockResolvedValue(undefined);
  const prisma = {
    $transaction: jest.fn((work: (client: unknown) => Promise<unknown>) => work(transaction)),
  };
  // The fakes implement only what the use case calls; the casts adapt them to the class types.
  const useCase = new UpdateSettingsUseCase(
    prisma as unknown as PrismaService,
    repository as unknown as SettingsRepository,
    audit,
  );
  const queries = new SettingsQueriesUseCase(repository as unknown as SettingsRepository);
  return { useCase, queries, repository, audit: { record }, prisma, transaction };
}

describe('UpdateSettingsUseCase', () => {
  it('stores a real change and writes one audit row in the same transaction', async () => {
    const { useCase, repository, audit, transaction } = setup();

    const result = await useCase.execute(
      AUTH,
      values({ assetTagPrefix: 'IT', warrantyReminderDays: [30, 90] }),
      UPDATED_AT.toISOString(),
      ORIGIN,
    );

    expect(repository.update).toHaveBeenCalledWith(
      transaction,
      values({ assetTagPrefix: 'IT', warrantyReminderDays: [90, 30] }),
      UPDATED_AT,
    );
    expect(audit.record).toHaveBeenCalledTimes(1);
    expect(audit.record).toHaveBeenCalledWith(transaction, {
      actorId: 'admin-1',
      action: 'settings.update',
      entityType: 'organization_settings',
      entityId: '1',
      outcome: 'SUCCESS',
      metadata: { changedFields: ['assetTagPrefix', 'warrantyReminderDays'] },
      origin: ORIGIN,
    });
    expect(result.assetTagPrefix).toBe('IT');
  });

  it('writes nothing when no value changes', async () => {
    const { useCase, repository, audit } = setup();

    const result = await useCase.execute(
      AUTH,
      values({ warrantyReminderDays: [0, 30, 60, 90] }),
      UPDATED_AT.toISOString(),
      ORIGIN,
    );

    expect(result).toBe(CURRENT);
    expect(repository.update).not.toHaveBeenCalled();
    expect(audit.record).not.toHaveBeenCalled();
  });

  it('refuses a stale copy with STALE_UPDATE and writes nothing', async () => {
    const { useCase, repository, audit } = setup();

    await expect(
      useCase.execute(AUTH, values({ name: 'Other' }), '2026-01-01T00:00:00.000Z', ORIGIN),
    ).rejects.toMatchObject({ code: 'STALE_UPDATE', status: 409 });
    expect(repository.update).not.toHaveBeenCalled();
    expect(audit.record).not.toHaveBeenCalled();
  });

  it('refuses with STALE_UPDATE when the row changed between the read and the write', async () => {
    const { useCase, repository, audit } = setup();
    repository.update.mockResolvedValue(null);

    await expect(
      useCase.execute(AUTH, values({ name: 'Other' }), UPDATED_AT.toISOString(), ORIGIN),
    ).rejects.toMatchObject({ code: 'STALE_UPDATE', status: 409 });
    expect(audit.record).not.toHaveBeenCalled();
  });

  it('refuses a currency change with CURRENCY_IN_USE once an asset has a cost (T64)', async () => {
    const { useCase, repository, audit } = setup();
    repository.anyAssetHasCost.mockResolvedValue(true);

    await expect(
      useCase.execute(AUTH, values({ currency: 'EUR' }), UPDATED_AT.toISOString(), ORIGIN),
    ).rejects.toMatchObject({ code: 'CURRENCY_IN_USE', status: 409 });
    expect(repository.update).not.toHaveBeenCalled();
    expect(audit.record).not.toHaveBeenCalled();
  });

  it('does not look for asset costs when the currency is unchanged', async () => {
    const { useCase, repository } = setup();
    repository.anyAssetHasCost.mockResolvedValue(true);

    await useCase.execute(AUTH, values({ name: 'Other' }), UPDATED_AT.toISOString(), ORIGIN);

    expect(repository.anyAssetHasCost).not.toHaveBeenCalled();
    expect(repository.update).toHaveBeenCalledTimes(1);
  });

  it.each([
    [{ currency: 'XYZ' }, 'INVALID_CURRENCY'],
    [{ timeZone: 'Mars/Base' }, 'INVALID_TIME_ZONE'],
    [{ warrantyReminderDays: [30, 30] }, 'INVALID_REMINDER_DAYS'],
  ])('refuses %p with %s before opening a transaction', async (change, code) => {
    const { useCase, prisma, repository } = setup();

    await expect(
      useCase.execute(AUTH, values(change), UPDATED_AT.toISOString(), ORIGIN),
    ).rejects.toMatchObject({ code, status: 400 });
    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(repository.update).not.toHaveBeenCalled();
  });

  it('fails as an internal error when the settings row is missing, without creating one', async () => {
    const { useCase, repository } = setup(null);

    await expect(
      useCase.execute(AUTH, values({ name: 'Other' }), UPDATED_AT.toISOString(), ORIGIN),
    ).rejects.toThrow('Organization settings row is missing');
    expect(repository.update).not.toHaveBeenCalled();
  });
});

describe('SettingsQueriesUseCase', () => {
  it('returns the stored settings', async () => {
    const { queries } = setup();

    await expect(queries.get()).resolves.toBe(CURRENT);
  });

  it('fails as an internal error when the settings row is missing', async () => {
    const { queries } = setup(null);

    await expect(queries.get()).rejects.toThrow('Organization settings row is missing');
  });
});
