import { AuditService } from '../../audit/audit.service';
import type { AuthContext, RequestOrigin } from '../../common/app-request';
import type { PrismaService } from '../../database/prisma.service';
import type { AssetScope } from '../asset-scope';
import type { AssetExportFilter, AssetRecord, AssetRepository } from '../asset.repository';
import { EXPORT_LIMIT, ExportAssetsUseCase } from './export-assets.use-case';

const ORIGIN: RequestOrigin = { ipAddress: '127.0.0.1', traceId: 'trace-1', userAgent: undefined };
const FILTER: AssetExportFilter = {
  search: undefined,
  status: undefined,
  condition: undefined,
  categoryId: undefined,
  departmentId: undefined,
  locationId: undefined,
  sortBy: 'assetTag',
  sortDirection: 'asc',
};

function auth(permissions: string[], departmentId?: string): AuthContext {
  return {
    userId: 'user-1',
    email: 'caller@example.test',
    roleCodes: [],
    permissions: new Set(['assets.export', ...permissions]),
    mustChangePassword: false,
    employeeId: undefined,
    departmentId,
  };
}

function row(tag: string): AssetRecord {
  return {
    id: tag,
    assetTag: tag,
    name: 'Synthetic',
    manufacturer: null,
    model: null,
    serialNumber: null,
    description: null,
    purchaseDate: null,
    purchaseCost: null,
    vendor: null,
    invoiceNumber: null,
    warrantyStartDate: null,
    warrantyEndDate: null,
    warrantyProvider: null,
    warrantyReference: null,
    amcDetails: null,
    usefulLifeYears: null,
    residualValue: null,
    departmentId: null,
    condition: 'NEW',
    status: 'AVAILABLE',
    remarks: null,
    customValues: {},
    createdAt: new Date('2026-12-01T00:00:00.000Z'),
    updatedAt: new Date('2026-12-01T00:00:00.000Z'),
    category: { id: 'c-1', code: 'MONITOR', name: 'Monitor', customFieldDefinitions: [] },
    location: null,
    department: null,
    assignments: [],
    documents: [],
  };
}

async function failure(work: Promise<unknown>): Promise<unknown> {
  try {
    await work;
  } catch (error) {
    return error;
  }
  throw new Error('Expected the export to fail');
}

function setup(rows: AssetRecord[]) {
  const repository = {
    exportRows: jest
      .fn<Promise<AssetRecord[]>, [AssetExportFilter, AssetScope, number]>()
      .mockResolvedValue(rows),
  };
  const audit = new AuditService();
  const record = jest.spyOn(audit, 'record').mockResolvedValue(undefined);
  const prisma = { name: 'prisma' };
  // The fakes implement only what the use case calls; the casts adapt them to the class types.
  const useCase = new ExportAssetsUseCase(
    prisma as unknown as PrismaService,
    repository as unknown as AssetRepository,
    audit,
  );
  return { useCase, repository, record, prisma };
}

describe('ExportAssetsUseCase', () => {
  it('asks for one row more than the cap, writes the file and one audit row', async () => {
    const { useCase, repository, record, prisma } = setup([row('AST-1'), row('AST-2')]);

    const csv = await useCase.export(
      auth(['assets.read']),
      { ...FILTER, status: 'AVAILABLE', search: 'syn' },
      ['assetTag'],
      ORIGIN,
    );

    expect(csv).toBe('\uFEFFAsset tag\r\nAST-1\r\nAST-2\r\n');
    expect(repository.exportRows).toHaveBeenCalledWith(
      { ...FILTER, status: 'AVAILABLE', search: 'syn' },
      { kind: 'all' },
      EXPORT_LIMIT + 1,
    );
    expect(record).toHaveBeenCalledTimes(1);
    expect(record).toHaveBeenCalledWith(prisma, {
      actorId: 'user-1',
      action: 'asset.export',
      entityType: 'asset',
      outcome: 'SUCCESS',
      metadata: { rowCount: 2, columns: ['assetTag'], filters: ['search', 'status'] },
      origin: ORIGIN,
    });
  });

  it('allows exactly the cap', async () => {
    const rows = Array.from({ length: EXPORT_LIMIT }, (_unused, index) =>
      row(`AST-${String(index)}`),
    );
    const { useCase } = setup(rows);

    const csv = await useCase.export(auth(['assets.read']), FILTER, ['assetTag'], ORIGIN);

    expect(csv.split('\r\n')).toHaveLength(EXPORT_LIMIT + 2);
  });

  it('refuses more than the cap with EXPORT_TOO_LARGE and writes no audit row', async () => {
    const rows = Array.from({ length: EXPORT_LIMIT + 1 }, (_unused, index) =>
      row(`A-${String(index)}`),
    );
    const { useCase, record } = setup(rows);

    const error = await failure(
      useCase.export(auth(['assets.read']), FILTER, ['assetTag'], ORIGIN),
    );

    expect(error).toMatchObject({ status: 409, code: 'EXPORT_TOO_LARGE' });
    expect(record).not.toHaveBeenCalled();
  });

  it("limits a department reader's query to their own department scope (ALC-6)", async () => {
    const { useCase, repository } = setup([]);

    await useCase.export(auth(['assets.read.department'], 'd-1'), FILTER, ['assetTag'], ORIGIN);

    expect(repository.exportRows).toHaveBeenCalledWith(
      FILTER,
      { kind: 'department', departmentId: 'd-1' },
      EXPORT_LIMIT + 1,
    );
  });

  it('keeps the scope when a department reader filters by another department', async () => {
    const { useCase, repository, record } = setup([]);

    const csv = await useCase.export(
      auth(['assets.read.department'], 'd-1'),
      { ...FILTER, departmentId: 'd-2' },
      ['assetTag'],
      ORIGIN,
    );

    expect(csv).toBe('\uFEFFAsset tag\r\n');
    expect(repository.exportRows).toHaveBeenCalledWith(
      { ...FILTER, departmentId: 'd-2' },
      { kind: 'department', departmentId: 'd-1' },
      EXPORT_LIMIT + 1,
    );
    expect(record).toHaveBeenCalledWith(
      expectAnything(),
      expectMetadata({ rowCount: 0, columns: ['assetTag'], filters: ['departmentId'] }),
    );
  });

  it('refuses a caller with no read scope', async () => {
    const { useCase, repository, record } = setup([]);

    const error = await failure(useCase.export(auth([]), FILTER, ['assetTag'], ORIGIN));

    expect(error).toMatchObject({ status: 403 });
    expect(repository.exportRows).not.toHaveBeenCalled();
    expect(record).not.toHaveBeenCalled();
  });
});

/** Matchers typed as unknown, so lint does not see an untyped value. */
function expectAnything(): unknown {
  return expect.anything() as unknown;
}

function expectMetadata(metadata: Record<string, unknown>): unknown {
  return expect.objectContaining({ metadata }) as unknown;
}
