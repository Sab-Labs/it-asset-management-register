import type { AssetQueriesUseCase } from '../../assets/use-cases/manage-asset.use-case';
import { AuditService } from '../../audit/audit.service';
import { AppError } from '../../common/app-error';
import type { AuthContext, RequestOrigin } from '../../common/app-request';
import type { DatabaseClient, PrismaService } from '../../database/prisma.service';
import { Prisma } from '../../generated/prisma/client';
import type {
  DepreciationAsset,
  DepreciationRepository,
  DepreciationSettings,
} from '../depreciation.repository';
import { ManageDepreciationUseCase } from './manage-depreciation.use-case';

const UPDATED_AT = new Date('2026-12-10T08:00:00.000Z');
const AUTH: AuthContext = {
  userId: 'manager-1',
  email: 'am@example.test',
  roleCodes: ['asset_manager'],
  permissions: new Set(['depreciation.read', 'depreciation.manage']),
  mustChangePassword: false,
  employeeId: undefined,
  departmentId: undefined,
};
const ORIGIN: RequestOrigin = { ipAddress: '127.0.0.1', traceId: 'trace-1', userAgent: undefined };

const STORED: DepreciationAsset = {
  id: 'asset-1',
  status: 'AVAILABLE',
  purchaseCost: new Prisma.Decimal('1200'),
  purchaseDate: new Date('2026-01-15T00:00:00.000Z'),
  usefulLifeYears: 5,
  residualValue: new Prisma.Decimal('200'),
  updatedAt: UPDATED_AT,
  retirement: null,
};

/** In-memory stand-ins: the transaction hands the same fake client to every step. */
function setup(found: DepreciationAsset | null, written: DepreciationAsset | null = found) {
  const transaction = { name: 'transaction' };
  const repository = {
    findAsset: jest
      .fn<Promise<DepreciationAsset | null>, [string, DatabaseClient?]>()
      .mockResolvedValue(found),
    timeZone: jest.fn<Promise<string>, [DatabaseClient?]>().mockResolvedValue('UTC'),
    updateSettings: jest
      .fn<Promise<DepreciationAsset | null>, [DatabaseClient, string, DepreciationSettings, Date]>()
      .mockResolvedValue(written),
  };
  const assets = { getById: jest.fn().mockResolvedValue({ id: 'asset-1' }) };
  const audit = new AuditService();
  const record = jest.spyOn(audit, 'record').mockResolvedValue(undefined);
  const prisma = {
    $transaction: jest.fn((work: (client: unknown) => Promise<unknown>) => work(transaction)),
  };
  // The fakes implement only what the use case calls; the casts adapt them to the class types.
  const useCase = new ManageDepreciationUseCase(
    prisma as unknown as PrismaService,
    repository as unknown as DepreciationRepository,
    assets as unknown as AssetQueriesUseCase,
    audit,
  );
  return { useCase, repository, record };
}

async function codeOf(work: Promise<unknown>): Promise<string | undefined> {
  try {
    await work;
  } catch (error) {
    return error instanceof AppError ? error.code : 'not an AppError';
  }
  return undefined;
}

describe('ManageDepreciationUseCase', () => {
  it('answers 404 if the asset disappears after the scope check', async () => {
    const { useCase } = setup(null);

    expect(await codeOf(useCase.get(AUTH, 'asset-1', ORIGIN))).toBe('NOT_FOUND');
    expect(
      await codeOf(
        useCase.update(
          AUTH,
          'asset-1',
          { usefulLifeYears: 5, residualValue: null },
          UPDATED_AT.toISOString(),
          ORIGIN,
        ),
      ),
    ).toBe('NOT_FOUND');
  });

  it('treats 200 and 200.00 as the same residual and writes nothing', async () => {
    const { useCase, repository, record } = setup(STORED);

    const view = await useCase.update(
      AUTH,
      'asset-1',
      { usefulLifeYears: 5, residualValue: '200' },
      UPDATED_AT.toISOString(),
      ORIGIN,
    );

    expect(view.residualValue).toBe('200.00');
    expect(repository.updateSettings).not.toHaveBeenCalled();
    expect(record).not.toHaveBeenCalled();
  });

  it('refuses a write that lost a race, without an audit row', async () => {
    const { useCase, record } = setup(STORED, null);

    expect(
      await codeOf(
        useCase.update(
          AUTH,
          'asset-1',
          { usefulLifeYears: 6, residualValue: '200.00' },
          UPDATED_AT.toISOString(),
          ORIGIN,
        ),
      ),
    ).toBe('STALE_UPDATE');
    expect(record).not.toHaveBeenCalled();
  });

  it('stops the figures at an earlier retirement date', async () => {
    const { useCase } = setup({
      ...STORED,
      status: 'RETIRED',
      retirement: { retirementDate: new Date('2026-07-15T00:00:00.000Z') },
    });

    const view = await useCase.get(AUTH, 'asset-1', ORIGIN);

    expect(view.result).toMatchObject({ asOf: '2026-07-15', accumulatedDepreciation: '100.00' });
  });
});
