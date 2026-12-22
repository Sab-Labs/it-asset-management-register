import { execFileSync } from 'node:child_process';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Logger } from '@nestjs/common';
import { BlobServiceClient, StorageSharedKeyCredential } from '@azure/storage-blob';
import type { ContainerClient } from '@azure/storage-blob';
import request from 'supertest';
import type TestAgent from 'supertest/lib/agent';
import { AssetDocumentRepository } from '../src/assets/documents/asset-document.repository';
import { documentContainerNames } from '../src/assets/documents/azure-blob-document-store';
import { FILE_SCANNER } from '../src/assets/documents/file-scanner';
import { RescanDocumentsUseCase } from '../src/assets/documents/rescan-documents.use-case';
import type { FileScanner, ScanVerdict } from '../src/assets/documents/file-scanner';
import type { AzureBlobStorageConfig } from '../src/config/app-config';
import type { AssetDocumentKind } from '../src/generated/prisma/enums';
import { samplePdf, samplePng } from './support/sample-files';
import { createTestApp, createTestUser, resetDatabase, signIn } from './support/test-app';
import type { TestApp } from './support/test-app';

/*
 * The Azure Blob document store against a real, disposable Azurite (STO-3). Run it with
 * `npm run test:blob`: that script starts a fresh emulator with a random account and key, sets
 * the variables below, runs this file and removes the emulator and its volume. The default
 * `npm test` leaves this file out, since it needs Docker.
 */
function required(name: string): string {
  const value = process.env[name];
  if (value === undefined || value === '') {
    throw new Error(`${name} is not set: run this suite with npm run test:blob`);
  }
  return value;
}

const STORAGE: AzureBlobStorageConfig = {
  driver: 'azure-blob',
  endpoint: required('BLOB_TEST_ENDPOINT'),
  accountName: required('BLOB_TEST_ACCOUNT_NAME'),
  accountKey: required('BLOB_TEST_ACCOUNT_KEY'),
  containerPrefix: 'itamtest',
};
/** The emulator's Docker container, for the restart test. */
const EMULATOR = required('BLOB_TEST_CONTAINER');
const NAMES = documentContainerNames(STORAGE.containerPrefix);
const ASSETS = '/api/v1/assets';
const TICKETS = '/api/v1/maintenance-requests';
const READY = '/api/v1/health/ready';

/** Stands in for ClamAV (SEC-12), so each verdict can be chosen; test-only. */
class FakeScanner implements FileScanner {
  verdict: ScanVerdict = 'unavailable';

  scan(): Promise<ScanVerdict> {
    return Promise.resolve(this.verdict);
  }
}

/** Collects a download's raw bytes. */
function binary(test: request.Test): request.Test {
  return test.buffer(true).parse((response, done) => {
    const chunks: Buffer[] = [];
    response.on('data', (chunk: Buffer) => chunks.push(chunk));
    response.on('end', () => {
      done(null, Buffer.concat(chunks));
    });
  });
}

async function waitFor(check: () => Promise<boolean>, what: string): Promise<void> {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    if (await check()) {
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error(`Timed out waiting for ${what}`);
}

describe('asset documents in Azure Blob Storage (Azurite)', () => {
  const scanner = new FakeScanner();
  const service = new BlobServiceClient(
    STORAGE.endpoint,
    new StorageSharedKeyCredential(STORAGE.accountName, STORAGE.accountKey),
  );
  const containers: Record<AssetDocumentKind, ContainerClient> = {
    IMAGE: service.getContainerClient(NAMES.IMAGE),
    INVOICE: service.getContainerClient(NAMES.INVOICE),
    DOCUMENT: service.getContainerClient(NAMES.DOCUMENT),
    SERVICE_REPORT: service.getContainerClient(NAMES.SERVICE_REPORT),
  };
  let testApp: TestApp;
  let uploadDir: string;
  let manager: TestAgent;
  let assetId: string;
  let assetPath: string;
  let itDepartment: string;

  async function startApp(): Promise<TestApp> {
    return createTestApp({ uploadDir, documentStorage: STORAGE }, (builder) =>
      builder.overrideProvider(FILE_SCANNER).useValue(scanner),
    );
  }

  async function blobNames(kind: AssetDocumentKind): Promise<string[]> {
    const names: string[] = [];
    for await (const blob of containers[kind].listBlobsFlat()) {
      names.push(blob.name);
    }
    return names;
  }

  async function blobBytes(kind: AssetDocumentKind, name: string): Promise<Buffer> {
    return containers[kind].getBlobClient(name).downloadToBuffer();
  }

  async function storageNameOf(documentId: string): Promise<string> {
    const row = await testApp.prisma.assetDocument.findUniqueOrThrow({
      where: { id: documentId },
      select: { storageName: true },
    });
    return row.storageName;
  }

  function upload(agent: TestAgent, kind: string, bytes: Buffer, path = assetPath) {
    const contentType = kind === 'image' ? 'image/png' : 'application/pdf';
    const filename = kind === 'image' ? 'Photo.png' : 'Invoice 2026.pdf';
    return agent.post(path).field('kind', kind).attach('file', bytes, { filename, contentType });
  }

  async function asRole(role: string): Promise<TestAgent> {
    const email = `${role}-blob@example.test`;
    await createTestUser(testApp.prisma, { email, roleCodes: [role] });
    return signIn(testApp.server, email);
  }

  beforeAll(async () => {
    uploadDir = await mkdtemp(join(tmpdir(), 'itam-blob-uploads-'));
    testApp = await startApp();
  });

  beforeEach(async () => {
    scanner.verdict = 'clean';
    for (const kind of Object.keys(containers) as AssetDocumentKind[]) {
      for (const name of await blobNames(kind)) {
        await containers[kind].deleteBlob(name);
      }
    }
    await resetDatabase(testApp.prisma);
    await createTestUser(testApp.prisma, {
      email: 'am@example.test',
      roleCodes: ['asset_manager'],
    });
    manager = await signIn(testApp.server, 'am@example.test');
    itDepartment = (await testApp.prisma.department.create({ data: { code: 'IT', name: 'IT' } }))
      .id;
    const monitors = await testApp.prisma.assetCategory.findUniqueOrThrow({
      where: { code: 'MONITOR' },
      select: { id: true },
    });
    const created = await manager.post(ASSETS).send({
      name: 'Synthetic monitor',
      categoryId: monitors.id,
      condition: 'good',
      departmentId: itDepartment,
    });
    expect(created.status).toBe(201);
    assetId = (created.body as { id: string }).id;
    assetPath = `${ASSETS}/${assetId}/documents`;
  });

  afterAll(async () => {
    await testApp.app.close();
    await rm(uploadDir, { recursive: true, force: true });
  });

  describe('start-up', () => {
    it('creates one private container per document kind', async () => {
      for (const container of Object.values(containers)) {
        expect(await container.exists()).toBe(true);
        expect((await container.getAccessPolicy()).blobPublicAccess).toBeUndefined();
      }
    });

    it('refuses anonymous reads of a container', async () => {
      const anonymous = await fetch(`${containers.INVOICE.url}?restype=container&comp=list`);

      expect([401, 403, 404]).toContain(anonymous.status);
    });

    it('refuses to start when a container allows public access (T159)', async () => {
      await containers.DOCUMENT.setAccessPolicy('blob');
      try {
        await expect(startApp()).rejects.toThrow('public access');
      } finally {
        await containers.DOCUMENT.setAccessPolicy();
      }
    });

    it('refuses to start with a wrong account key', async () => {
      const wrongKey = Buffer.alloc(64, 1).toString('base64');

      await expect(
        createTestApp({ uploadDir, documentStorage: { ...STORAGE, accountKey: wrongKey } }),
      ).rejects.toThrow();
    });

    it('is ready while the containers answer', async () => {
      expect((await request(testApp.server).get(READY)).status).toBe(200);
    });
  });

  describe('upload, retrieval and download', () => {
    it.each([
      ['image', 'IMAGE', samplePng()],
      ['invoice', 'INVOICE', samplePdf(32)],
      ['document', 'DOCUMENT', samplePdf(64)],
    ] as const)(
      'stores a %s in its own container under the generated UUID',
      async (kind, stored, bytes) => {
        const response = await upload(manager, kind, bytes);

        expect(response.status).toBe(201);
        const document = response.body as { id: string; name: string; scanStatus: string };
        expect(document).toMatchObject({ scanStatus: 'clean' });
        expect(Object.keys(document)).not.toContain('storageName');
        const storageName = await storageNameOf(document.id);
        expect(await blobNames(stored)).toEqual([storageName]);
        expect(await blobBytes(stored, storageName)).toEqual(bytes);
        for (const other of Object.keys(containers) as AssetDocumentKind[]) {
          if (other !== stored) {
            expect(await blobNames(other)).toEqual([]);
          }
        }
        // Metadata stays in PostgreSQL: display name, size, hash and scan status.
        const row = await testApp.prisma.assetDocument.findUniqueOrThrow({
          where: { id: document.id },
        });
        expect(row).toMatchObject({ sizeBytes: bytes.length, scanStatus: 'CLEAN' });
        expect(row.sha256).toMatch(/^[0-9a-f]{64}$/);
        // Nothing reaches the filesystem store.
        expect(await readdir(uploadDir)).toEqual([]);

        const listed = await manager.get(assetPath);
        expect((listed.body as { id: string }[]).map((item) => item.id)).toEqual([document.id]);
        const download = await binary(manager.get(`${assetPath}/${document.id}/download`));
        expect(download.status).toBe(200);
        expect(download.body).toEqual(bytes);
        expect(download.headers['content-disposition']).toMatch(/^attachment;/);
        expect(download.headers['x-content-type-options']).toBe('nosniff');
      },
    );

    it("shows an asset's photo from the asset-images container (DOC-6, DOC-7)", async () => {
      const bytes = samplePng();
      const uploaded = await manager
        .post(assetPath)
        .field('kind', 'image')
        .attach('file', bytes, 'Front.png');
      expect(uploaded.status).toBe(201);
      const { id } = uploaded.body as { id: string };

      const viewed = await binary(manager.get(`${assetPath}/${id}/view`));

      expect(viewed.status).toBe(200);
      expect(viewed.body).toEqual(bytes);
      expect(viewed.headers['content-type']).toBe('image/png');
      const asset = await manager.get(assetPath.replace(/\/documents$/, ''));
      expect(asset.body).toMatchObject({ photoDocumentId: id });
    });

    it('stores a maintenance service report in the maintenance-reports container', async () => {
      const tech = await asRole('it_support');
      const techUser = await testApp.prisma.user.findUniqueOrThrow({
        where: { email: 'it_support-blob@example.test' },
      });
      await testApp.prisma.employee.create({
        data: {
          employeeCode: 'E-TECH',
          fullName: 'Synthetic technician',
          email: 'it_support-blob@example.test',
          departmentId: itDepartment,
          userId: techUser.id,
        },
      });
      const raised = await manager
        .post(TICKETS)
        .send({ assetId, issueDescription: 'Screen flickers', priority: 'high' });
      expect(raised.status).toBe(201);
      const ticketId = (raised.body as { id: string }).id;
      const assigned = await manager
        .post(`${TICKETS}/${ticketId}/assign`)
        .send({ technicianId: techUser.id });
      expect(assigned.status).toBe(200);
      const report = samplePdf(48);

      const response = await upload(
        tech,
        'service_report',
        report,
        `${TICKETS}/${ticketId}/documents`,
      );

      expect(response.status).toBe(201);
      const documentId = (response.body as { id: string }).id;
      const storageName = await storageNameOf(documentId);
      expect(await blobNames('SERVICE_REPORT')).toEqual([storageName]);
      const download = await binary(
        tech.get(`${TICKETS}/${ticketId}/documents/${documentId}/download`),
      );
      expect(download.status).toBe(200);
      expect(download.body).toEqual(report);
    });
  });

  describe('scanning and quarantine', () => {
    it('keeps a file quarantined while the scanner is unavailable, and never serves it', async () => {
      scanner.verdict = 'unavailable';

      const response = await upload(manager, 'invoice', samplePdf());

      expect(response.status).toBe(201);
      const document = response.body as { id: string; scanStatus: string };
      expect(document.scanStatus).toBe('quarantined');
      expect(await blobNames('INVOICE')).toEqual([await storageNameOf(document.id)]);
      expect((await manager.get(`${assetPath}/${document.id}/download`)).status).toBe(409);
    });

    it('stores nothing for an infected file', async () => {
      scanner.verdict = 'infected';

      const response = await upload(manager, 'invoice', samplePdf());

      expect(response.status).toBe(422);
      expect(response.body).toMatchObject({ code: 'FILE_REJECTED' });
      expect(await blobNames('INVOICE')).toEqual([]);
      expect(await testApp.prisma.assetDocument.count()).toBe(0);
    });

    it('refuses a file that fails validation before anything is stored', async () => {
      const response = await upload(manager, 'invoice', Buffer.from('not a pdf'));

      expect(response.status).toBe(400);
      expect(response.body).toMatchObject({ code: 'UNSUPPORTED_FILE' });
      expect(await blobNames('INVOICE')).toEqual([]);
    });

    it('releases a file the rescan passes, and deletes the blob of one it finds infected', async () => {
      scanner.verdict = 'unavailable';
      const passed = (await upload(manager, 'invoice', samplePdf(16))).body as { id: string };
      const rescan = () => testApp.app.get(RescanDocumentsUseCase).rescanQuarantined();

      scanner.verdict = 'clean';
      expect(await rescan()).toMatchObject({ clean: 1 });
      expect((await manager.get(`${assetPath}/${passed.id}/download`)).status).toBe(200);

      scanner.verdict = 'unavailable';
      const infected = (await upload(manager, 'document', samplePdf(24))).body as { id: string };
      const infectedName = await storageNameOf(infected.id);
      expect(await blobNames('DOCUMENT')).toEqual([infectedName]);
      scanner.verdict = 'infected';
      expect(await rescan()).toMatchObject({ infected: 1 });

      expect(await blobNames('DOCUMENT')).toEqual([]);
      const row = await testApp.prisma.assetDocument.findUniqueOrThrow({
        where: { id: infected.id },
      });
      expect(row.scanStatus).toBe('INFECTED');
      expect((await manager.get(`${assetPath}/${infected.id}/download`)).status).toBe(409);
    });
  });

  describe('access control', () => {
    it('refuses anonymous callers and roles without the permission', async () => {
      const document = (await upload(manager, 'invoice', samplePdf())).body as { id: string };
      const employee = await asRole('employee');

      expect((await request(testApp.server).get(assetPath)).status).toBe(401);
      expect(
        (await request(testApp.server).get(`${assetPath}/${document.id}/download`)).status,
      ).toBe(401);
      expect((await upload(employee, 'invoice', samplePdf())).status).toBe(403);
      expect((await employee.get(`${assetPath}/${document.id}/download`)).status).toBe(403);
      expect(await blobNames('INVOICE')).toHaveLength(1);
    });

    it('does not reach a document through another asset', async () => {
      const document = (await upload(manager, 'invoice', samplePdf())).body as { id: string };
      const monitors = await testApp.prisma.assetCategory.findUniqueOrThrow({
        where: { code: 'MONITOR' },
      });
      const other = await manager
        .post(ASSETS)
        .send({ name: 'Other', categoryId: monitors.id, condition: 'good' });
      const otherPath = `${ASSETS}/${(other.body as { id: string }).id}/documents`;

      expect((await manager.get(`${otherPath}/${document.id}/download`)).status).toBe(404);
    });
  });

  describe('deletion', () => {
    it('removes a document softly: hidden and not downloadable, the blob kept, audited', async () => {
      const document = (await upload(manager, 'invoice', samplePdf())).body as { id: string };
      const storageName = await storageNameOf(document.id);

      expect((await manager.delete(`${assetPath}/${document.id}`)).status).toBe(204);

      expect((await manager.get(assetPath)).body).toEqual([]);
      expect((await manager.get(`${assetPath}/${document.id}/download`)).status).toBe(404);
      expect(await blobNames('INVOICE')).toEqual([storageName]);
      expect(
        await testApp.prisma.auditLog.count({
          where: { action: 'asset.document.remove', outcome: 'SUCCESS' },
        }),
      ).toBe(1);
    });
  });

  describe('storage and database failures', () => {
    it('removes the blob again when the database write fails (T76)', async () => {
      const create = jest
        .spyOn(AssetDocumentRepository.prototype, 'create')
        .mockRejectedValueOnce(new Error('synthetic database failure'));
      const errorLog = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
      try {
        const response = await upload(manager, 'invoice', samplePdf());

        expect(response.status).toBe(500);
        expect(response.body).toMatchObject({ code: 'INTERNAL_ERROR' });
      } finally {
        create.mockRestore();
        errorLog.mockRestore();
      }
      expect(await blobNames('INVOICE')).toEqual([]);
      expect(await testApp.prisma.assetDocument.count()).toBe(0);
    });

    it('records nothing when the blob cannot be written, and reports not ready', async () => {
      const errorLog = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
      await containers.INVOICE.delete();
      try {
        const response = await upload(manager, 'invoice', samplePdf());

        expect(response.status).toBe(500);
        expect(JSON.stringify(response.body)).not.toContain(STORAGE.accountName);
        expect(await testApp.prisma.assetDocument.count()).toBe(0);
        expect((await request(testApp.server).get(READY)).status).toBe(503);
      } finally {
        errorLog.mockRestore();
        // Azurite may briefly refuse re-creating a just-deleted container.
        await waitFor(async () => {
          try {
            await containers.INVOICE.createIfNotExists();
            return true;
          } catch {
            return false;
          }
        }, 'the invoices container to come back');
      }
      expect((await request(testApp.server).get(READY)).status).toBe(200);
    });

    it('audits a failure when a blob has gone missing', async () => {
      const document = (await upload(manager, 'invoice', samplePdf())).body as { id: string };
      await containers.INVOICE.deleteBlob(await storageNameOf(document.id));
      const errorLog = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
      try {
        const response = await manager.get(`${assetPath}/${document.id}/download`);

        expect(response.status).toBe(500);
        expect(JSON.stringify(response.body)).not.toContain(STORAGE.endpoint);
      } finally {
        errorLog.mockRestore();
      }
      expect(
        await testApp.prisma.auditLog.count({
          where: { action: 'asset.document.download', outcome: 'FAILURE' },
        }),
      ).toBe(1);
    });
  });

  describe('persistence', () => {
    it('keeps blobs across an emulator restart; not ready while it is down', async () => {
      const bytes = samplePdf(80);
      const document = (await upload(manager, 'invoice', bytes)).body as { id: string };

      execFileSync('docker', ['stop', EMULATOR], { stdio: 'ignore' });
      try {
        expect((await request(testApp.server).get(READY)).status).toBe(503);
      } finally {
        execFileSync('docker', ['start', EMULATOR], { stdio: 'ignore' });
      }
      await waitFor(
        async () => (await request(testApp.server).get(READY)).status === 200,
        'the emulator to come back',
      );

      const download = await binary(manager.get(`${assetPath}/${document.id}/download`));
      expect(download.status).toBe(200);
      expect(download.body).toEqual(bytes);
    }, 120_000);
  });
});
