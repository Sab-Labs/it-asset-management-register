import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Logger } from '@nestjs/common';
import request from 'supertest';
import type TestAgent from 'supertest/lib/agent';
import { FILE_SCANNER } from '../src/assets/documents/file-scanner';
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

/** Stands in for the scanner Security will choose (SEC-12); test-only. */
class FakeScanner implements FileScanner {
  verdict: ScanVerdict = 'unavailable';

  scan(): Promise<ScanVerdict> {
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

  describe('security', () => {
    it.each(ROLE_CODES)('%s trying to upload, list, download and remove', async (role) => {
      scanner.verdict = 'clean';
      const document = await uploaded();
      const caller = await asRole(
        role,
        role === 'department_manager' ? itDepartment.id : undefined,
      );
      const canManage = role === 'super_admin' || role === 'asset_manager';
      const canRead = role !== 'employee';

      const created = await upload(caller, samplePdf());
      const listed = await caller.get(assetPath);
      const downloaded = await caller.get(`${assetPath}/${document.id}/download`);
      const removed = await caller.delete(`${assetPath}/${document.id}`);

      expect(created.status).toBe(canManage ? 201 : 403);
      expect(listed.status).toBe(canRead ? 200 : 403);
      expect(downloaded.status).toBe(canRead ? 200 : 403);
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
