import { samplePdf } from '../../../test/support/sample-files';
import { AuditService } from '../../audit/audit.service';
import type { AuthContext, RequestOrigin } from '../../common/app-request';
import type { PrismaService } from '../../database/prisma.service';
import type { AssetQueriesUseCase } from '../use-cases/manage-asset.use-case';
import type { AssetDocumentRecord, AssetDocumentRepository } from './asset-document.repository';
import type { DocumentStore, StoredFileRef } from './document-store';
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
    findCurrent: jest.fn<Promise<AssetDocumentRecord | null>, [string, string, boolean]>(),
  };
  const storage = {
    write: jest.fn<Promise<void>, [StoredFileRef, Buffer]>().mockResolvedValue(undefined),
    remove: jest.fn<Promise<void>, [StoredFileRef]>().mockResolvedValue(undefined),
    read: jest.fn<Promise<Buffer>, [StoredFileRef]>().mockResolvedValue(Buffer.from('bytes')),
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
    storage as unknown as DocumentStore,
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

  // The kind travels with every write, so a store can keep each kind apart (private blob
  // containers per kind), and the generated UUID is the only name it ever sees.
  it('stores the bytes under a generated name, tagged with the document kind', async () => {
    const { useCase, storage, created } = setup('unavailable');

    await useCase.upload(AUTH, 'asset-1', 'invoice', FILE, ORIGIN);

    const [ref, bytes] = storage.write.mock.calls[0] ?? [];
    expect(ref?.kind).toBe('INVOICE');
    expect(ref?.storageName).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    );
    expect(ref?.storageName).not.toContain('Invoice');
    expect(bytes).toBe(FILE.buffer);
    expect(created).toEqual([expect.objectContaining({ storageName: ref?.storageName })]);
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

describe('ManageDocumentsUseCase.view', () => {
  function stored(overrides: Partial<AssetDocumentRecord> = {}): AssetDocumentRecord {
    // Only the fields the use case reads; the cast adapts the partial record to the full type.
    return {
      id: 'doc-1',
      kind: 'IMAGE',
      scanStatus: 'CLEAN',
      storageName: 'b7c1d6c2-1a4e-4f7b-9c3d-2e5f6a7b8c9d',
      contentType: 'image/png',
      name: 'Laptop.png',
      ...overrides,
    } as unknown as AssetDocumentRecord;
  }

  it('returns the bytes of a clean image of the asset', async () => {
    const { useCase, documents, storage } = setup();
    documents.findCurrent.mockResolvedValueOnce(stored());

    const result = await useCase.view(AUTH, 'asset-1', 'doc-1', ORIGIN);

    expect(result.content.toString()).toBe('bytes');
    expect(result.document.contentType).toBe('image/png');
    expect(storage.read).toHaveBeenCalledWith({
      kind: 'IMAGE',
      storageName: 'b7c1d6c2-1a4e-4f7b-9c3d-2e5f6a7b8c9d',
    });
  });

  // Viewing is not audited (DOC-6); the Download stays the audited way to take a file.
  it('writes no audit row', async () => {
    const { useCase, documents, record } = setup();
    documents.findCurrent.mockResolvedValueOnce(stored());

    await useCase.view(AUTH, 'asset-1', 'doc-1', ORIGIN);

    expect(record).not.toHaveBeenCalled();
  });

  it("looks only among the asset's own documents, never a maintenance ticket's", async () => {
    const { useCase, documents } = setup();
    documents.findCurrent.mockResolvedValueOnce(stored());

    await useCase.view(AUTH, 'asset-1', 'doc-1', ORIGIN);

    expect(documents.findCurrent).toHaveBeenCalledWith('asset-1', 'doc-1', false);
  });

  it('checks the asset scope before looking up the document', async () => {
    const { useCase, queries, documents, storage } = setup();
    queries.getById.mockRejectedValueOnce(new Error('not found'));

    await expect(useCase.view(AUTH, 'asset-1', 'doc-1', ORIGIN)).rejects.toThrow('not found');
    expect(documents.findCurrent).not.toHaveBeenCalled();
    expect(storage.read).not.toHaveBeenCalled();
  });

  it('answers 404 for a missing or removed document, without auditing', async () => {
    const { useCase, documents, storage, record } = setup();
    documents.findCurrent.mockResolvedValueOnce(null);

    const error = await failure(useCase.view(AUTH, 'asset-1', 'doc-1', ORIGIN));

    expect(error).toMatchObject({ status: 404 });
    expect(storage.read).not.toHaveBeenCalled();
    expect(record).not.toHaveBeenCalled();
  });

  it.each(['INVOICE', 'DOCUMENT', 'SERVICE_REPORT'] as const)(
    'answers 404 for a %s, so no PDF is ever shown inline',
    async (kind) => {
      const { useCase, documents, storage } = setup();
      documents.findCurrent.mockResolvedValueOnce(stored({ kind, contentType: 'application/pdf' }));

      const error = await failure(useCase.view(AUTH, 'asset-1', 'doc-1', ORIGIN));

      expect(error).toMatchObject({ status: 404 });
      expect(storage.read).not.toHaveBeenCalled();
    },
  );

  it.each(['QUARANTINED', 'INFECTED'] as const)(
    'refuses a %s image with DOCUMENT_NOT_AVAILABLE',
    async (scanStatus) => {
      const { useCase, documents, storage } = setup();
      documents.findCurrent.mockResolvedValueOnce(stored({ scanStatus }));

      const error = await failure(useCase.view(AUTH, 'asset-1', 'doc-1', ORIGIN));

      expect(error).toMatchObject({ status: 409, code: 'DOCUMENT_NOT_AVAILABLE' });
      expect(storage.read).not.toHaveBeenCalled();
    },
  );

  it('passes on a storage read failure', async () => {
    const { useCase, documents, storage } = setup();
    documents.findCurrent.mockResolvedValueOnce(stored());
    storage.read.mockRejectedValueOnce(new Error('synthetic storage failure'));

    await expect(useCase.view(AUTH, 'asset-1', 'doc-1', ORIGIN)).rejects.toThrow(
      'synthetic storage failure',
    );
  });
});
