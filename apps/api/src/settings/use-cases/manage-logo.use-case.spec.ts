import { createHash } from 'node:crypto';
import { samplePdf, samplePng } from '../../../test/support/sample-files';
import type { FileScanner, ScanVerdict } from '../../assets/documents/file-scanner';
import { AuditService } from '../../audit/audit.service';
import type { AuthContext, RequestOrigin } from '../../common/app-request';
import type { DatabaseClient, PrismaService } from '../../database/prisma.service';
import type {
  LogoContent,
  LogoRecord,
  NewLogo,
  OrganizationLogoRepository,
} from '../organization-logo.repository';
import { LogoQueriesUseCase, ManageLogoUseCase } from './manage-logo.use-case';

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

const PREVIOUS: LogoRecord = {
  id: 'logo-old',
  contentType: 'image/jpeg',
  sizeBytes: 10,
  sha256: '0'.repeat(64),
  uploadedAt: new Date('2026-12-01T00:00:00.000Z'),
};

/** In-memory stand-ins: the transaction hands the same fake client to every step. */
function setup(options: { current?: LogoRecord | null; verdict?: ScanVerdict } = {}) {
  const transaction = { name: 'transaction' };
  const repository = {
    findCurrent: jest
      .fn<Promise<LogoRecord | null>, [DatabaseClient?]>()
      .mockResolvedValue(options.current ?? null),
    findCurrentContent: jest.fn<Promise<LogoContent | null>, []>().mockResolvedValue(null),
    create: jest
      .fn<Promise<LogoRecord>, [DatabaseClient, NewLogo]>()
      .mockImplementation((_database, data) =>
        Promise.resolve({
          id: 'logo-new',
          contentType: data.contentType,
          sizeBytes: data.sizeBytes,
          sha256: data.sha256,
          uploadedAt: new Date('2026-12-17T00:00:00.000Z'),
        }),
      ),
    markRemoved: jest
      .fn<Promise<boolean>, [DatabaseClient, string, string]>()
      .mockResolvedValue(true),
  };
  const scan = jest
    .fn<Promise<ScanVerdict>, [Buffer]>()
    .mockResolvedValue(options.verdict ?? 'clean');
  const scanner: FileScanner = { scan };
  // A real audit service whose write is replaced, so no database is needed.
  const audit = new AuditService();
  const record = jest.spyOn(audit, 'record').mockResolvedValue(undefined);
  const prisma = {
    $transaction: jest.fn((work: (client: unknown) => Promise<unknown>) => work(transaction)),
  };
  // The fakes implement only what the use cases call; the casts adapt them to the class types.
  const useCase = new ManageLogoUseCase(
    prisma as unknown as PrismaService,
    repository as unknown as OrganizationLogoRepository,
    scanner,
    audit,
  );
  const queries = new LogoQueriesUseCase(repository as unknown as OrganizationLogoRepository);
  return { useCase, queries, repository, scan, audit: { record }, prisma, transaction };
}

describe('ManageLogoUseCase.upload', () => {
  it('stores a clean logo and audits it in one serializable transaction', async () => {
    const { useCase, repository, audit, prisma, transaction } = setup();
    const bytes = samplePng(64);

    const logo = await useCase.upload(AUTH, bytes, ORIGIN);

    expect(prisma.$transaction).toHaveBeenCalledWith(expect.any(Function), {
      isolationLevel: 'Serializable',
    });
    expect(repository.markRemoved).not.toHaveBeenCalled();
    expect(repository.create).toHaveBeenCalledWith(transaction, {
      content: bytes,
      contentType: 'image/png',
      sizeBytes: 64,
      sha256: createHash('sha256').update(bytes).digest('hex'),
      uploadedById: 'admin-1',
    });
    expect(audit.record).toHaveBeenCalledTimes(1);
    expect(audit.record).toHaveBeenCalledWith(transaction, {
      actorId: 'admin-1',
      action: 'settings.logo.upload',
      entityType: 'organization_logo',
      entityId: 'logo-new',
      outcome: 'SUCCESS',
      metadata: { contentType: 'image/png', sizeBytes: 64, replacedLogoId: null },
      origin: ORIGIN,
    });
    expect(logo.id).toBe('logo-new');
  });

  it('retires the current logo when replacing it, and names it in the audit row', async () => {
    const { useCase, repository, audit, transaction } = setup({ current: PREVIOUS });

    await useCase.upload(AUTH, samplePng(), ORIGIN);

    expect(repository.markRemoved).toHaveBeenCalledWith(transaction, 'logo-old', 'admin-1');
    expect(repository.create).toHaveBeenCalledTimes(1);
    expect(audit.record).toHaveBeenCalledWith(
      transaction,
      expect.objectContaining({
        metadata: expect.objectContaining({ replacedLogoId: 'logo-old' }) as unknown,
      }),
    );
  });

  it('refuses with STALE_UPDATE when the current logo changed under it', async () => {
    const { useCase, repository, audit } = setup({ current: PREVIOUS });
    repository.markRemoved.mockResolvedValue(false);

    await expect(useCase.upload(AUTH, samplePng(), ORIGIN)).rejects.toMatchObject({
      code: 'STALE_UPDATE',
      status: 409,
    });
    expect(repository.create).not.toHaveBeenCalled();
    expect(audit.record).not.toHaveBeenCalled();
  });

  it('refuses a file that is not a PNG or JPEG before scanning it', async () => {
    const { useCase, scan, prisma } = setup();

    await expect(useCase.upload(AUTH, samplePdf(), ORIGIN)).rejects.toMatchObject({
      code: 'UNSUPPORTED_FILE',
      status: 400,
    });
    expect(scan).not.toHaveBeenCalled();
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('rejects an infected file with FILE_REJECTED, stores nothing and audits the failure', async () => {
    const { useCase, repository, audit, prisma } = setup({ verdict: 'infected' });

    await expect(useCase.upload(AUTH, samplePng(), ORIGIN)).rejects.toMatchObject({
      code: 'FILE_REJECTED',
      status: 422,
    });
    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(repository.create).not.toHaveBeenCalled();
    expect(audit.record).toHaveBeenCalledWith(prisma, {
      actorId: 'admin-1',
      action: 'settings.logo.upload',
      entityType: 'organization_logo',
      outcome: 'FAILURE',
      metadata: { reason: 'FILE_REJECTED' },
      origin: ORIGIN,
    });
  });

  it('fails closed with SCAN_UNAVAILABLE when the scanner gives no verdict', async () => {
    const { useCase, repository, audit } = setup({ verdict: 'unavailable' });

    await expect(useCase.upload(AUTH, samplePng(), ORIGIN)).rejects.toMatchObject({
      code: 'SCAN_UNAVAILABLE',
      status: 503,
    });
    expect(repository.create).not.toHaveBeenCalled();
    expect(audit.record).not.toHaveBeenCalled();
  });
});

describe('ManageLogoUseCase.remove', () => {
  it('retires the current logo and audits it in one transaction', async () => {
    const { useCase, repository, audit, transaction } = setup({ current: PREVIOUS });

    await useCase.remove(AUTH, ORIGIN);

    expect(repository.markRemoved).toHaveBeenCalledWith(transaction, 'logo-old', 'admin-1');
    expect(audit.record).toHaveBeenCalledWith(transaction, {
      actorId: 'admin-1',
      action: 'settings.logo.remove',
      entityType: 'organization_logo',
      entityId: 'logo-old',
      outcome: 'SUCCESS',
      origin: ORIGIN,
    });
  });

  it('answers 404 when no logo is set, and audits nothing', async () => {
    const { useCase, repository, audit } = setup();

    await expect(useCase.remove(AUTH, ORIGIN)).rejects.toMatchObject({ status: 404 });
    expect(repository.markRemoved).not.toHaveBeenCalled();
    expect(audit.record).not.toHaveBeenCalled();
  });

  it('refuses with STALE_UPDATE when the logo was removed under it', async () => {
    const { useCase, repository, audit } = setup({ current: PREVIOUS });
    repository.markRemoved.mockResolvedValue(false);

    await expect(useCase.remove(AUTH, ORIGIN)).rejects.toMatchObject({
      code: 'STALE_UPDATE',
      status: 409,
    });
    expect(audit.record).not.toHaveBeenCalled();
  });
});

describe('LogoQueriesUseCase', () => {
  it('returns the current logo, or null when there is none', async () => {
    await expect(setup({ current: PREVIOUS }).queries.current()).resolves.toBe(PREVIOUS);
    await expect(setup().queries.current()).resolves.toBeNull();
  });

  it('returns the current bytes', async () => {
    const { queries, repository } = setup();
    const stored: LogoContent = { ...PREVIOUS, content: samplePng() };
    repository.findCurrentContent.mockResolvedValue(stored);

    await expect(queries.content()).resolves.toBe(stored);
  });

  it('answers 404 for the bytes when no logo is set', async () => {
    await expect(setup().queries.content()).rejects.toMatchObject({ status: 404 });
  });
});
