import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Logger } from '@nestjs/common';
import request from 'supertest';
import type TestAgent from 'supertest/lib/agent';
import { FilesystemDocumentStore } from '../src/assets/documents/document-storage';
import { FILE_SCANNER } from '../src/assets/documents/file-scanner';
import { RescanDocumentsUseCase } from '../src/assets/documents/rescan-documents.use-case';
import type { FileScanner, ScanVerdict } from '../src/assets/documents/file-scanner';
import { samplePdf, samplePng } from './support/sample-files';
import { createTestApp, createTestUser, resetDatabase, signIn } from './support/test-app';
import type { TestApp } from './support/test-app';

const ROLE_CODES = ['super_admin', 'asset_manager', 'it_support', 'department_manager', 'employee'];
const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

interface AssetDocument {
  id: string;
  kind: string;
  name: string;
  contentType: string;
  sizeBytes: number;
  scanStatus: string;
  uploadedBy: string | null;
  uploadedAt: string;
}

/** Stands in for ClamAV (SEC-12), so each verdict can be chosen; test-only. */
class FakeScanner implements FileScanner {
  verdict: ScanVerdict = 'unavailable';
  scanned: Buffer[] = [];

  scan(bytes: Buffer): Promise<ScanVerdict> {
    this.scanned.push(bytes);
    return Promise.resolve(this.verdict);
  }
}

describe('asset documents', () => {
  let testApp: TestApp;
  let uploadDir: string;
  const scanner = new FakeScanner();
  let manager: TestAgent;
  let assetId: string;
  let assetPath: string;
  let itDepartment: { id: string };

  beforeAll(async () => {
    uploadDir = await mkdtemp(join(tmpdir(), 'itam-documents-'));
    testApp = await createTestApp({ uploadDir }, (builder) =>
      builder.overrideProvider(FILE_SCANNER).useValue(scanner),
    );
  });

  beforeEach(async () => {
    scanner.verdict = 'unavailable';
    scanner.scanned = [];
    await resetDatabase(testApp.prisma);
    await createTestUser(testApp.prisma, {
      email: 'am@example.test',
      roleCodes: ['asset_manager'],
    });
    manager = await signIn(testApp.server, 'am@example.test');
    const monitors = await testApp.prisma.assetCategory.findUniqueOrThrow({
      where: { code: 'MONITOR' },
      select: { id: true },
    });
    itDepartment = await testApp.prisma.department.create({
      data: { code: 'IT', name: 'IT' },
      select: { id: true },
    });
    const created = await manager.post('/api/v1/assets').send({
      name: 'Synthetic monitor',
      categoryId: monitors.id,
      condition: 'good',
      departmentId: itDepartment.id,
    });
    expect(created.status).toBe(201);
    assetId = (created.body as { id: string }).id;
    assetPath = `/api/v1/assets/${assetId}/documents`;
  });

  afterAll(async () => {
    await testApp.app.close();
    await rm(uploadDir, { recursive: true, force: true });
  });

  function upload(
    agent: TestAgent,
    bytes: Buffer,
    name = 'Invoice.pdf',
    kind = 'invoice',
    path = assetPath,
  ) {
    return agent.post(path).field('kind', kind).attach('file', bytes, {
      filename: name,
      contentType: 'application/pdf',
    });
  }

  async function uploaded(bytes: Buffer = samplePdf(), kind = 'invoice'): Promise<AssetDocument> {
    const response = await upload(manager, bytes, 'Invoice.pdf', kind);
    expect(response.status).toBe(201);
    return response.body as AssetDocument;
  }

  async function auditRows(action: string) {
    return testApp.prisma.auditLog.findMany({
      where: { action },
      orderBy: { createdAt: 'asc' },
      select: { outcome: true, metadata: true, entityId: true },
    });
  }

  async function asRole(role: string, departmentId?: string): Promise<TestAgent> {
    const email = `${role}@example.test`;
    const user = await createTestUser(testApp.prisma, { email, roleCodes: [role] });
    if (departmentId !== undefined) {
      await testApp.prisma.employee.create({
        data: {
          employeeCode: `E-${role}`,
          fullName: `Synthetic ${role}`,
          email,
          departmentId,
          userId: user.id,
        },
      });
    }
    return signIn(testApp.server, email);
  }

  describe('POST /assets/:id/documents', () => {
    it('stores a PDF under a generated name and keeps it quarantined without a scanner', async () => {
      const bytes = samplePdf();

      const document = await uploaded(bytes);

      expect(document).toMatchObject({
        kind: 'invoice',
        name: 'Invoice.pdf',
        contentType: 'application/pdf',
        sizeBytes: bytes.length,
        scanStatus: 'quarantined',
        uploadedBy: 'am@example.test',
      });
      const stored = await testApp.prisma.assetDocument.findUniqueOrThrow({
        where: { id: document.id },
      });
      expect(stored.storageName).toMatch(/^[0-9a-f-]{36}$/);
      expect(stored.sha256).toMatch(/^[0-9a-f]{64}$/);
      expect(readFileSync(join(uploadDir, stored.storageName))).toEqual(bytes);
      expect(Object.keys(document)).not.toContain('storageName');
    });

    // Regression for the storage interface: every kind still lands flat in UPLOAD_DIR under its
    // UUID, where files stored before the interface already live, and downloads intact.
    it.each([
      ['image', samplePng()],
      ['document', samplePdf(64)],
    ])('stores a %s flat in the upload folder and serves it back intact', async (kind, bytes) => {
      scanner.verdict = 'clean';

      const document = await uploaded(bytes, kind);

      const stored = await testApp.prisma.assetDocument.findUniqueOrThrow({
        where: { id: document.id },
      });
      expect(readFileSync(join(uploadDir, stored.storageName))).toEqual(bytes);
      const download = await manager
        .get(`${assetPath}/${document.id}/download`)
        .buffer(true)
        .parse((response, done) => {
          const chunks: Buffer[] = [];
          response.on('data', (chunk: Buffer) => chunks.push(chunk));
          response.on('end', () => {
            done(null, Buffer.concat(chunks));
          });
        });
      expect(download.status).toBe(200);
      expect(download.body).toEqual(bytes);
    });

    it('marks a file clean when the scanner says so', async () => {
      scanner.verdict = 'clean';

      expect((await uploaded()).scanStatus).toBe('clean');
    });

    it('refuses an infected file, stores nothing and records the refusal', async () => {
      scanner.verdict = 'infected';
      const filesBefore = readdirSync(uploadDir).length;

      const response = await upload(manager, samplePdf());

      expect(response.status).toBe(422);
      expect(response.body).toMatchObject({ code: 'FILE_REJECTED' });
      expect(await testApp.prisma.assetDocument.count()).toBe(0);
      expect(readdirSync(uploadDir)).toHaveLength(filesBefore);
      const rows = await auditRows('asset.document.upload');
      expect(rows).toEqual([
        { outcome: 'FAILURE', metadata: { reason: 'FILE_REJECTED' }, entityId: assetId },
      ]);
    });

    it('takes an image as an image', async () => {
      const response = await upload(manager, samplePng(), 'photo.png', 'image');

      expect(response.status).toBe(201);
      expect(response.body).toMatchObject({ kind: 'image', contentType: 'image/png' });
    });

    it.each([
      ['text named .pdf', Buffer.from('not a pdf at all'), 'invoice', 'UNSUPPORTED_FILE'],
      ['an SVG', Buffer.from('<svg><script>alert(1)</script></svg>'), 'image', 'UNSUPPORTED_FILE'],
      [
        'a PNG with a zip after it',
        Buffer.concat([samplePng(), Buffer.from('PK\x03\x04')]),
        'image',
        'UNSUPPORTED_FILE',
      ],
      ['an empty file', Buffer.alloc(0), 'invoice', 'UNSUPPORTED_FILE'],
      ['a PDF as an image', samplePdf(), 'image', 'UNSUPPORTED_FILE'],
      ['an unknown kind', samplePdf(), 'contract', 'VALIDATION_FAILED'],
    ])('refuses %s with 400', async (_label, bytes, kind, code) => {
      const response = await upload(manager, bytes, 'Invoice.pdf', kind);

      expect(response.status).toBe(400);
      expect(response.body).toMatchObject({ code });
      expect(await testApp.prisma.assetDocument.count()).toBe(0);
    });

    it('refuses a request with no file, two files or an unknown field', async () => {
      const none = await manager.post(assetPath).field('kind', 'invoice');
      const two = await manager
        .post(assetPath)
        .field('kind', 'invoice')
        .attach('file', samplePdf(), 'a.pdf')
        .attach('file', samplePdf(), 'b.pdf');
      const extra = await manager
        .post(assetPath)
        .field('kind', 'invoice')
        .field('scanStatus', 'clean')
        .attach('file', samplePdf(), 'a.pdf');

      expect([none.status, two.status, extra.status]).toEqual([400, 400, 400]);
      expect(none.body).toMatchObject({ code: 'FILE_REQUIRED' });
      expect(extra.body).toMatchObject({ code: 'VALIDATION_FAILED' });
      expect(await testApp.prisma.assetDocument.count()).toBe(0);
    });

    it('refuses a file over 10 MB with 413', async () => {
      const response = await upload(manager, samplePdf(MAX_UPLOAD_BYTES + 1));

      expect(response.status).toBe(413);
      expect(response.body).toMatchObject({ code: 'PAYLOAD_TOO_LARGE' });
    });

    it('allows 50 current documents per asset and refuses the 51st', async () => {
      const creator = await testApp.prisma.user.findUniqueOrThrow({
        where: { email: 'am@example.test' },
      });
      await testApp.prisma.assetDocument.createMany({
        data: Array.from({ length: 50 }, (_unused, index) => ({
          assetId,
          kind: 'DOCUMENT' as const,
          name: `Synthetic ${String(index)}.pdf`,
          storageName: crypto.randomUUID(),
          contentType: 'application/pdf',
          sizeBytes: 10,
          sha256: '0'.repeat(64),
          uploadedById: creator.id,
        })),
      });

      const response = await upload(manager, samplePdf());

      expect(response.status).toBe(409);
      expect(response.body).toMatchObject({ code: 'TOO_MANY_DOCUMENTS' });
    });

    it('keeps a path in the file name as a plain display name', async () => {
      const response = await upload(manager, samplePdf(), '../../etc/passwd.pdf');

      expect(response.status).toBe(201);
      expect((response.body as AssetDocument).name).toBe('passwd.pdf');
    });

    it('audits the upload without the file name', async () => {
      const document = await uploaded();

      const rows = await auditRows('asset.document.upload');
      expect(rows).toEqual([
        {
          outcome: 'SUCCESS',
          entityId: assetId,
          metadata: {
            documentId: document.id,
            kind: 'invoice',
            contentType: 'application/pdf',
            sizeBytes: document.sizeBytes,
            scanStatus: 'quarantined',
          },
        },
      ]);
    });

    it('answers 404 for an unknown asset', async () => {
      const response = await upload(
        manager,
        samplePdf(),
        'a.pdf',
        'invoice',
        `/api/v1/assets/${crypto.randomUUID()}/documents`,
      );

      expect(response.status).toBe(404);
    });
  });

  describe('listing, downloading and removing', () => {
    it('lists current documents, newest first', async () => {
      const first = await uploaded();
      const second = await uploaded(samplePng(), 'image');

      const response = await manager.get(assetPath);

      expect(response.status).toBe(200);
      expect((response.body as AssetDocument[]).map((item) => item.id)).toEqual([
        second.id,
        first.id,
      ]);
    });

    it('downloads a clean file with safe headers, and audits it', async () => {
      scanner.verdict = 'clean';
      const bytes = samplePdf();
      const document = await uploaded(bytes);

      const response = await manager
        .get(`${assetPath}/${document.id}/download`)
        .buffer(true)
        .parse((res, callback) => {
          const chunks: Buffer[] = [];
          res.on('data', (chunk: Buffer) => chunks.push(chunk));
          res.on('end', () => {
            callback(null, Buffer.concat(chunks));
          });
        });

      expect(response.status).toBe(200);
      expect(response.body).toEqual(bytes);
      expect(response.headers['content-type']).toBe('application/pdf');
      expect(response.headers['content-disposition']).toBe(
        `attachment; filename="Invoice.pdf"; filename*=UTF-8''Invoice.pdf`,
      );
      expect(response.headers['x-content-type-options']).toBe('nosniff');
      expect(response.headers['content-security-policy']).toBe("default-src 'none'");
      expect(response.headers['cache-control']).toBe('no-store');
      expect(await auditRows('asset.document.download')).toEqual([
        { outcome: 'SUCCESS', entityId: assetId, metadata: { documentId: document.id } },
      ]);
    });

    it('refuses to download a quarantined file', async () => {
      const document = await uploaded();

      const response = await manager.get(`${assetPath}/${document.id}/download`);

      expect(response.status).toBe(409);
      expect(response.body).toMatchObject({ code: 'DOCUMENT_NOT_AVAILABLE' });
      // CC-08: a refused download is a data-access attempt and is audited as a failure.
      expect(await auditRows('asset.document.download')).toEqual([
        {
          outcome: 'FAILURE',
          entityId: assetId,
          metadata: { documentId: document.id, reason: 'DOCUMENT_NOT_AVAILABLE' },
        },
      ]);
    });

    it('audits a download of an unknown or removed document as a failure', async () => {
      scanner.verdict = 'clean';
      const document = await uploaded();
      await manager.delete(`${assetPath}/${document.id}`);
      const unknownId = crypto.randomUUID();

      expect((await manager.get(`${assetPath}/${document.id}/download`)).status).toBe(404);
      expect((await manager.get(`${assetPath}/${unknownId}/download`)).status).toBe(404);
      expect(await auditRows('asset.document.download')).toEqual([
        {
          outcome: 'FAILURE',
          entityId: assetId,
          metadata: { documentId: document.id, reason: 'DOCUMENT_NOT_FOUND' },
        },
        {
          outcome: 'FAILURE',
          entityId: assetId,
          metadata: { documentId: unknownId, reason: 'DOCUMENT_NOT_FOUND' },
        },
      ]);
    });

    // CC-08: the success row used to be written before the bytes were read.
    it('audits a failure, not a success, when the stored bytes cannot be read', async () => {
      scanner.verdict = 'clean';
      const document = await uploaded();
      const stored = await testApp.prisma.assetDocument.findUniqueOrThrow({
        where: { id: document.id },
      });
      await rm(join(uploadDir, stored.storageName));
      const errorLog = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);

      const response = await manager.get(`${assetPath}/${document.id}/download`);

      expect(response.status).toBe(500);
      expect(response.body).toMatchObject({ code: 'INTERNAL_ERROR' });
      expect(JSON.stringify(response.body)).not.toContain(uploadDir);
      expect(await auditRows('asset.document.download')).toEqual([
        {
          outcome: 'FAILURE',
          entityId: assetId,
          metadata: { documentId: document.id, reason: 'FILE_UNREADABLE' },
        },
      ]);
      errorLog.mockRestore();
    });

    it('removes a document softly: hidden, not downloadable, bytes kept, audited', async () => {
      scanner.verdict = 'clean';
      const document = await uploaded();

      const removed = await manager.delete(`${assetPath}/${document.id}`);

      expect(removed.status).toBe(204);
      expect((await manager.get(assetPath)).body).toEqual([]);
      expect((await manager.get(`${assetPath}/${document.id}/download`)).status).toBe(404);
      expect((await manager.delete(`${assetPath}/${document.id}`)).status).toBe(404);
      const stored = await testApp.prisma.assetDocument.findUniqueOrThrow({
        where: { id: document.id },
      });
      expect(stored.removedAt).not.toBeNull();
      expect(existsSync(join(uploadDir, stored.storageName))).toBe(true);
      expect(await auditRows('asset.document.remove')).toEqual([
        { outcome: 'SUCCESS', entityId: assetId, metadata: { documentId: document.id } },
      ]);
    });

    it('does not reach a document through another asset or a random id', async () => {
      scanner.verdict = 'clean';
      const document = await uploaded();
      const monitors = await testApp.prisma.assetCategory.findUniqueOrThrow({
        where: { code: 'MONITOR' },
        select: { id: true },
      });
      const other = await manager
        .post('/api/v1/assets')
        .send({ name: 'Other', categoryId: monitors.id, condition: 'good' });
      const otherPath = `/api/v1/assets/${(other.body as { id: string }).id}/documents`;

      expect((await manager.get(`${otherPath}/${document.id}/download`)).status).toBe(404);
      expect((await manager.delete(`${otherPath}/${document.id}`)).status).toBe(404);
      expect((await manager.get(`${assetPath}/${crypto.randomUUID()}/download`)).status).toBe(404);
      expect((await manager.get(`${assetPath}/not-a-uuid/download`)).status).toBe(400);
    });
  });

  describe('viewing images (DOC-6)', () => {
    const view = (agent: TestAgent, documentId: string, path = assetPath) =>
      agent
        .get(`${path}/${documentId}/view`)
        .buffer(true)
        .parse((res, callback) => {
          const chunks: Buffer[] = [];
          res.on('data', (chunk: Buffer) => chunks.push(chunk));
          res.on('end', () => {
            callback(null, Buffer.concat(chunks));
          });
        });

    it('shows a clean image in place, with safe headers, and does not audit it', async () => {
      scanner.verdict = 'clean';
      const bytes = samplePng();
      const created = await upload(manager, bytes, 'Front.png', 'image');
      expect(created.status).toBe(201);
      const document = created.body as AssetDocument;

      const response = await view(manager, document.id);

      expect(response.status).toBe(200);
      expect(response.body).toEqual(bytes);
      expect(response.headers['content-type']).toBe('image/png');
      expect(response.headers['content-disposition']).toBe(
        `inline; filename="Front.png"; filename*=UTF-8''Front.png`,
      );
      expect(response.headers['x-content-type-options']).toBe('nosniff');
      expect(response.headers['content-security-policy']).toBe("default-src 'none'");
      expect(response.headers['cross-origin-resource-policy']).toBe('same-origin');
      expect(response.headers['cache-control']).toBe('private, no-store');
      expect(await auditRows('asset.document.view')).toEqual([]);
      expect(await auditRows('asset.document.download')).toEqual([]);
    });

    it('never shows a PDF in place, even a clean one', async () => {
      scanner.verdict = 'clean';
      const document = await uploaded(samplePdf(), 'document');

      const response = await manager.get(`${assetPath}/${document.id}/view`);

      expect(response.status).toBe(404);
      expect(response.headers['content-type']).toMatch(/^application\/json/);
    });

    it('refuses a quarantined image', async () => {
      const document = await uploaded(samplePng(), 'image');

      const response = await manager.get(`${assetPath}/${document.id}/view`);

      expect(response.status).toBe(409);
      expect(response.body).toMatchObject({ code: 'DOCUMENT_NOT_AVAILABLE' });
    });

    it('does not show a removed image, or one through another asset or a random id', async () => {
      scanner.verdict = 'clean';
      const removed = await uploaded(samplePng(), 'image');
      const kept = await uploaded(samplePng(), 'image');
      await manager.delete(`${assetPath}/${removed.id}`);
      const monitors = await testApp.prisma.assetCategory.findUniqueOrThrow({
        where: { code: 'MONITOR' },
        select: { id: true },
      });
      const other = await manager
        .post('/api/v1/assets')
        .send({ name: 'Other', categoryId: monitors.id, condition: 'good' });
      const otherPath = `/api/v1/assets/${(other.body as { id: string }).id}/documents`;

      expect((await manager.get(`${assetPath}/${removed.id}/view`)).status).toBe(404);
      expect((await manager.get(`${otherPath}/${kept.id}/view`)).status).toBe(404);
      expect((await manager.get(`${assetPath}/${crypto.randomUUID()}/view`)).status).toBe(404);
      expect((await manager.get(`${assetPath}/not-a-uuid/view`)).status).toBe(400);
    });

    it('hides the images of another department from a Department Manager', async () => {
      scanner.verdict = 'clean';
      const document = await uploaded(samplePng(), 'image');
      const hr = await testApp.prisma.department.create({
        data: { code: 'HR', name: 'HR' },
        select: { id: true },
      });
      const caller = await asRole('department_manager', hr.id);

      expect((await caller.get(`${assetPath}/${document.id}/view`)).status).toBe(404);
    });

    it('refuses anonymous callers', async () => {
      scanner.verdict = 'clean';
      const document = await uploaded(samplePng(), 'image');

      const response = await request(testApp.server).get(`${assetPath}/${document.id}/view`);

      expect(response.status).toBe(401);
    });
  });

  describe('the photo of an asset (DOC-7)', () => {
    const assetUrl = () => `/api/v1/assets/${assetId}`;
    const photoOf = async (agent: TestAgent): Promise<string | null> => {
      const one = await agent.get(assetUrl());
      const list = await agent.get('/api/v1/assets');
      expect([one.status, list.status]).toEqual([200, 200]);
      const single = one.body as { photoDocumentId: string | null };
      const listed = (list.body as { items: { photoDocumentId: string | null }[] }).items[0];
      // The page and the list must always agree.
      expect(listed?.photoDocumentId).toBe(single.photoDocumentId);
      return single.photoDocumentId;
    };

    it('is the newest clean image, and goes back to the one before when that is removed', async () => {
      expect(await photoOf(manager)).toBeNull();
      scanner.verdict = 'clean';
      const first = await uploaded(samplePng(), 'image');
      expect(await photoOf(manager)).toBe(first.id);
      const second = await uploaded(samplePng(), 'image');
      expect(await photoOf(manager)).toBe(second.id);

      await manager.delete(`${assetPath}/${second.id}`);

      expect(await photoOf(manager)).toBe(first.id);
    });

    it('is never an unscanned image, an infected one or another kind of file', async () => {
      const waiting = await uploaded(samplePng(), 'image');
      expect(await photoOf(manager)).toBeNull();
      await testApp.prisma.assetDocument.update({
        where: { id: waiting.id },
        data: { scanStatus: 'INFECTED' },
      });
      scanner.verdict = 'clean';
      await uploaded(samplePdf(), 'invoice');
      await uploaded(samplePng(), 'document');

      expect(await photoOf(manager)).toBeNull();
    });

    it('is not named to an employee who only holds the asset (ALC-4)', async () => {
      scanner.verdict = 'clean';
      const photo = await uploaded(samplePng(), 'image');
      const holder = await asRole('employee', itDepartment.id);
      const employee = await testApp.prisma.employee.findFirstOrThrow({
        where: { employeeCode: 'E-employee' },
        select: { id: true },
      });
      const allocator = await testApp.prisma.user.findUniqueOrThrow({
        where: { email: 'am@example.test' },
        select: { id: true },
      });
      await testApp.prisma.assetAssignment.create({
        data: {
          assetId,
          employeeId: employee.id,
          status: 'ACTIVE',
          allocatedOn: new Date('2026-12-01'),
          acknowledgedAt: new Date(),
          conditionAtAllocation: 'GOOD',
          allocatedById: allocator.id,
        },
      });

      expect(await photoOf(holder)).toBeNull();
      expect((await holder.get(`${assetPath}/${photo.id}/view`)).status).toBe(403);
      expect(await photoOf(manager)).toBe(photo.id);
    });

    it('is named to a Department Manager for their own department', async () => {
      scanner.verdict = 'clean';
      const photo = await uploaded(samplePng(), 'image');
      const caller = await asRole('department_manager', itDepartment.id);

      expect(await photoOf(caller)).toBe(photo.id);
      expect((await caller.get(`${assetPath}/${photo.id}/view`)).status).toBe(200);
    });
  });

  describe('rescanning quarantined files (H-02, DOC-3)', () => {
    const rescan = () => testApp.app.get(RescanDocumentsUseCase).rescanQuarantined();
    const storedOf = (id: string) =>
      testApp.prisma.assetDocument.findUniqueOrThrow({ where: { id } });

    it('releases a quarantined file the scanner now passes, and audits it', async () => {
      const bytes = samplePdf();
      const document = await uploaded(bytes);
      scanner.verdict = 'clean';
      scanner.scanned = [];

      expect(await rescan()).toEqual({ scanned: 1, clean: 1, infected: 0, pending: 0 });

      expect(scanner.scanned).toEqual([bytes]);
      expect((await storedOf(document.id)).scanStatus).toBe('CLEAN');
      expect((await manager.get(`${assetPath}/${document.id}/download`)).status).toBe(200);
      const [row] = await testApp.prisma.auditLog.findMany({
        where: { action: 'asset.document.scan' },
      });
      expect(row).toMatchObject({
        actorId: null,
        outcome: 'SUCCESS',
        entityType: 'asset',
        entityId: assetId,
        metadata: { documentId: document.id, scanStatus: 'clean' },
      });
    });

    it('deletes the bytes of a file found infected, keeps the row, and never serves it', async () => {
      const document = await uploaded();
      const { storageName } = await storedOf(document.id);
      scanner.verdict = 'infected';

      expect(await rescan()).toEqual({ scanned: 1, clean: 0, infected: 1, pending: 0 });

      expect((await storedOf(document.id)).scanStatus).toBe('INFECTED');
      expect(existsSync(join(uploadDir, storageName))).toBe(false);
      const listed = (await manager.get(assetPath)).body as AssetDocument[];
      expect(listed.map((item) => item.scanStatus)).toEqual(['infected']);
      const download = await manager.get(`${assetPath}/${document.id}/download`);
      expect([download.status, (download.body as { code: string }).code]).toEqual([
        409,
        'DOCUMENT_NOT_AVAILABLE',
      ]);
      expect(await auditRows('asset.document.scan')).toEqual([
        {
          outcome: 'SUCCESS',
          entityId: assetId,
          metadata: { documentId: document.id, scanStatus: 'infected' },
        },
      ]);
      // An infected file is never scanned again.
      scanner.scanned = [];
      expect(await rescan()).toEqual({ scanned: 0, clean: 0, infected: 0, pending: 0 });
    });

    it('keeps a file quarantined, and records nothing, while there is no verdict', async () => {
      const document = await uploaded();

      expect(await rescan()).toEqual({ scanned: 1, clean: 0, infected: 0, pending: 1 });

      expect((await storedOf(document.id)).scanStatus).toBe('QUARANTINED');
      expect(await auditRows('asset.document.scan')).toEqual([]);
    });

    it('never releases bytes that changed on disk since the upload', async () => {
      const document = await uploaded();
      const { storageName } = await storedOf(document.id);
      writeFileSync(join(uploadDir, storageName), samplePdf(500));
      scanner.verdict = 'clean';
      scanner.scanned = [];
      const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);

      expect(await rescan()).toEqual({ scanned: 0, clean: 0, infected: 0, pending: 1 });

      expect(scanner.scanned).toEqual([]);
      expect((await storedOf(document.id)).scanStatus).toBe('QUARANTINED');
      expect(warn).toHaveBeenCalledWith(
        expect.objectContaining({ event: 'documents.rescan_skipped', reason: 'CHECKSUM_MISMATCH' }),
      );
      warn.mockRestore();
    });

    it('keeps a file quarantined when its bytes are missing', async () => {
      const document = await uploaded();
      await rm(join(uploadDir, (await storedOf(document.id)).storageName));
      const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);

      expect(await rescan()).toEqual({ scanned: 0, clean: 0, infected: 0, pending: 1 });

      expect((await storedOf(document.id)).scanStatus).toBe('QUARANTINED');
      expect(warn).toHaveBeenCalledWith(
        expect.objectContaining({ event: 'documents.rescan_skipped', reason: 'FILE_UNREADABLE' }),
      );
      warn.mockRestore();
    });

    it('carries on with the batch, and reports it, when infected bytes cannot be deleted', async () => {
      const infected = await uploaded();
      const next = await uploaded(samplePdf(300));
      scanner.verdict = 'infected';
      const remove = jest
        .spyOn(FilesystemDocumentStore.prototype, 'remove')
        .mockRejectedValueOnce(new Error('EACCES'));
      const error = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);

      expect(await rescan()).toEqual({ scanned: 2, clean: 0, infected: 2, pending: 0 });

      expect((await storedOf(infected.id)).scanStatus).toBe('INFECTED');
      expect((await storedOf(next.id)).scanStatus).toBe('INFECTED');
      expect(error).toHaveBeenCalledWith(
        expect.objectContaining({
          event: 'documents.infected_bytes_not_removed',
          documentId: infected.id,
        }),
      );
      remove.mockRestore();
      error.mockRestore();
    });

    it('reaches newer uploads even when a full batch of older files stays stuck', async () => {
      // 50 older rows whose bytes are gone never leave quarantine; they must not hide newer ones.
      const uploader = await testApp.prisma.user.findUniqueOrThrow({
        where: { email: 'am@example.test' },
        select: { id: true },
      });
      // On another asset, so the upload below stays within the 50-documents-per-asset limit.
      const { categoryId } = await testApp.prisma.asset.findUniqueOrThrow({
        where: { id: assetId },
        select: { categoryId: true },
      });
      const other = await manager
        .post('/api/v1/assets')
        .send({ name: 'Synthetic dock', categoryId, condition: 'good' });
      expect(other.status).toBe(201);
      await testApp.prisma.assetDocument.createMany({
        data: Array.from({ length: 50 }, (_, index) => ({
          assetId: (other.body as { id: string }).id,
          kind: 'DOCUMENT' as const,
          name: `Stuck ${String(index)}.pdf`,
          storageName: randomUUID(),
          contentType: 'application/pdf',
          sizeBytes: 1,
          sha256: '0'.repeat(64),
          uploadedById: uploader.id,
          uploadedAt: new Date(Date.UTC(2020, 0, 1, 0, 0, index)),
        })),
      });
      const fresh = await uploaded();
      scanner.verdict = 'clean';
      const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);

      await rescan();
      await rescan();

      expect((await storedOf(fresh.id)).scanStatus).toBe('CLEAN');
      warn.mockRestore();
    });

    it('leaves clean and removed files alone', async () => {
      scanner.verdict = 'clean';
      await uploaded();
      scanner.verdict = 'unavailable';
      const removed = await uploaded();
      expect((await manager.delete(`${assetPath}/${removed.id}`)).status).toBe(204);
      scanner.scanned = [];

      expect(await rescan()).toEqual({ scanned: 0, clean: 0, infected: 0, pending: 0 });
      expect(scanner.scanned).toEqual([]);
    });
  });

  describe('security', () => {
    it.each(ROLE_CODES)('%s trying to upload, list, download, view and remove', async (role) => {
      scanner.verdict = 'clean';
      const document = await uploaded();
      const image = await uploaded(samplePng(), 'image');
      const caller = await asRole(
        role,
        role === 'department_manager' ? itDepartment.id : undefined,
      );
      const canManage = role === 'super_admin' || role === 'asset_manager';
      const canRead = role !== 'employee';

      const created = await upload(caller, samplePdf());
      const listed = await caller.get(assetPath);
      const downloaded = await caller.get(`${assetPath}/${document.id}/download`);
      // An employee, even one holding the asset, sees no documents or images (ALC-4).
      const viewed = await caller.get(`${assetPath}/${image.id}/view`);
      const removed = await caller.delete(`${assetPath}/${document.id}`);

      expect(created.status).toBe(canManage ? 201 : 403);
      expect(listed.status).toBe(canRead ? 200 : 403);
      expect(downloaded.status).toBe(canRead ? 200 : 403);
      expect(viewed.status).toBe(canRead ? 200 : 403);
      expect(removed.status).toBe(canManage ? 204 : 403);
    });

    it('hides the documents of another department from a Department Manager, with a log', async () => {
      const hr = await testApp.prisma.department.create({
        data: { code: 'HR', name: 'HR' },
        select: { id: true },
      });
      const caller = await asRole('department_manager', hr.id);
      const warn = jest.spyOn(Logger.prototype, 'warn');

      const response = await caller.get(assetPath);

      expect(response.status).toBe(404);
      expect(
        warn.mock.calls.some(
          (call) =>
            JSON.stringify(call).includes('authz.denied') && JSON.stringify(call).includes(assetId),
        ),
      ).toBe(true);
      warn.mockRestore();
    });

    it('refuses anonymous, pending-password and deactivated callers', async () => {
      await createTestUser(testApp.prisma, {
        email: 'pending@example.test',
        roleCodes: ['asset_manager'],
        mustChangePassword: true,
      });
      await createTestUser(testApp.prisma, {
        email: 'gone@example.test',
        roleCodes: ['asset_manager'],
      });
      const pending = await signIn(testApp.server, 'pending@example.test');
      const gone = await signIn(testApp.server, 'gone@example.test');
      await testApp.prisma.user.update({
        where: { email: 'gone@example.test' },
        data: { isActive: false },
      });

      expect((await upload(request.agent(testApp.server), samplePdf())).status).toBe(401);
      expect((await upload(pending, samplePdf())).status).toBe(403);
      expect((await upload(gone, samplePdf())).status).toBe(401);
      expect(await testApp.prisma.assetDocument.count()).toBe(0);
    });

    it('refuses an upload from a foreign origin', async () => {
      const response = await manager
        .post(assetPath)
        .set('Origin', 'https://evil.example')
        .field('kind', 'invoice')
        .attach('file', samplePdf(), 'a.pdf');

      expect(response.status).toBe(403);
      expect(response.body).toMatchObject({ code: 'ORIGIN_NOT_ALLOWED' });
    });
  });
});
