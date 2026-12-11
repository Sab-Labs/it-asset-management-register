import { samplePdf } from '../../../test/support/sample-files';
import { AuditService } from '../../audit/audit.service';
import type { AuthContext, RequestOrigin } from '../../common/app-request';
import type { PrismaService } from '../../database/prisma.service';
import type { AssetQueriesUseCase } from '../use-cases/manage-asset.use-case';
import type { AssetDocumentRecord, AssetDocumentRepository } from './asset-document.repository';
import type { DocumentStorage } from './document-storage';
import type { FileScanner, ScanVerdict } from './file-scanner';
import { MAX_DOCUMENTS_PER_ASSET, ManageDocumentsUseCase } from './manage-documents.use-case';

const AUTH: AuthContext = {
  userId: 'user-1',
  email: 'am@example.test',
  roleCodes: ['asset_manager'],
  permissions: new Set(['assets.read', 'assets.manage']),
  mustChangePassword: false,
  employeeId: undefined,
  departmentId: undefined,
};
const ORIGIN: RequestOrigin = { ipAddress: '127.0.0.1', traceId: 'trace-1', userAgent: undefined };
const FILE = { buffer: samplePdf(), originalname: 'Invoice.pdf' };

async function failure(work: Promise<unknown>): Promise<unknown> {
  try {
    await work;
  } catch (error) {
    return error;
  }
  throw new Error('Expected the upload to fail');
}

function setup(verdict: ScanVerdict = 'unavailable', current = 0) {
  const transaction = { name: 'transaction' };
  const created: unknown[] = [];
  const documents = {
    countCurrent: jest.fn().mockResolvedValue(current),
    create: jest.fn().mockImplementation((_client: unknown, data: Record<string, unknown>) => {
      created.push(data);
      return Promise.resolve({ id: 'doc-1', ...data } as unknown as AssetDocumentRecord);
    }),
  };
  const storage = {
    write: jest.fn<Promise<void>, [string, Buffer]>().mockResolvedValue(undefined),
    remove: jest.fn<Promise<void>, [string]>().mockResolvedValue(undefined),
  };
  const scanner: FileScanner = { scan: jest.fn().mockResolvedValue(verdict) };
  const queries = { getById: jest.fn().mockResolvedValue({ id: 'asset-1' }) };
  const audit = new AuditService();
  const record = jest.spyOn(audit, 'record').mockResolvedValue(undefined);
  const prisma = {
    $transaction: jest.fn((work: (client: unknown) => Promise<unknown>) => work(transaction)),
  };
  // The fakes implement only what the use case calls; the casts adapt them to the class types.
  const useCase = new ManageDocumentsUseCase(
    prisma as unknown as PrismaService,
    documents as unknown as AssetDocumentRepository,
    queries as unknown as AssetQueriesUseCase,
    storage as unknown as DocumentStorage,
    scanner,
    audit,
  );
  return { useCase, documents, storage, record, created, queries };
}

describe('ManageDocumentsUseCase.upload', () => {
  it('stores the file, quarantines it without a scanner and audits the upload', async () => {
    const { useCase, storage, created, record } = setup('unavailable');

    await useCase.upload(AUTH, 'asset-1', 'invoice', FILE, ORIGIN);

    expect(storage.write).toHaveBeenCalledTimes(1);
    expect(created).toEqual([
      expect.objectContaining({ scanStatus: 'QUARANTINED', contentType: 'application/pdf' }),
    ]);
    expect(record).toHaveBeenCalledTimes(1);
  });

  it('marks the file clean when the scanner says so', async () => {
    const { useCase, created } = setup('clean');

    await useCase.upload(AUTH, 'asset-1', 'invoice', FILE, ORIGIN);

    expect(created).toEqual([expect.objectContaining({ scanStatus: 'CLEAN' })]);
  });

  it('refuses an infected file before anything is stored, and records the refusal', async () => {
    const { useCase, storage, documents, record } = setup('infected');

    const error = await failure(useCase.upload(AUTH, 'asset-1', 'invoice', FILE, ORIGIN));

    expect(error).toMatchObject({ status: 422, code: 'FILE_REJECTED' });
    expect(storage.write).not.toHaveBeenCalled();
    expect(documents.create).not.toHaveBeenCalled();
    expect(record).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ outcome: 'FAILURE', metadata: { reason: 'FILE_REJECTED' } }),
    );
  });

  it('refuses an unsupported file without scanning or storing it', async () => {
    const { useCase, storage } = setup('clean');

    const error = await failure(
      useCase.upload(AUTH, 'asset-1', 'invoice', { ...FILE, buffer: Buffer.from('x') }, ORIGIN),
    );

    expect(error).toMatchObject({ status: 400, code: 'UNSUPPORTED_FILE' });
    expect(storage.write).not.toHaveBeenCalled();
  });

  it('removes the stored file when the asset already has the most documents', async () => {
    const { useCase, storage } = setup('unavailable', MAX_DOCUMENTS_PER_ASSET);

    const error = await failure(useCase.upload(AUTH, 'asset-1', 'invoice', FILE, ORIGIN));

    expect(error).toMatchObject({ status: 409, code: 'TOO_MANY_DOCUMENTS' });
    expect(storage.remove).toHaveBeenCalledWith(storage.write.mock.calls[0]?.[0]);
  });

  it('removes the stored file when the database write fails (T76)', async () => {
    const { useCase, storage, documents } = setup();
    documents.create.mockRejectedValueOnce(new Error('synthetic database failure'));

    await expect(useCase.upload(AUTH, 'asset-1', 'invoice', FILE, ORIGIN)).rejects.toThrow(
      'synthetic database failure',
    );
    expect(storage.remove).toHaveBeenCalledWith(storage.write.mock.calls[0]?.[0]);
  });

  it('checks the asset scope before looking at the file', async () => {
    const { useCase, queries, storage } = setup();
    queries.getById.mockRejectedValueOnce(new Error('not found'));

    await expect(useCase.upload(AUTH, 'asset-1', 'invoice', FILE, ORIGIN)).rejects.toThrow(
      'not found',
    );
    expect(storage.write).not.toHaveBeenCalled();
  });
});
