import request from 'supertest';
import type TestAgent from 'supertest/lib/agent';
import { FILE_SCANNER } from '../src/assets/documents/file-scanner';
import type { FileScanner, ScanVerdict } from '../src/assets/documents/file-scanner';
import { sampleJpeg, samplePdf, samplePng } from './support/sample-files';
import { createTestApp, createTestUser, resetDatabase, signIn } from './support/test-app';
import type { TestApp } from './support/test-app';

const LOGO_PATH = '/api/v1/settings/logo';
const BRANDING_PATH = '/api/v1/settings/branding';
const MAX_LOGO_BYTES = 512 * 1024;
const ADMIN_EMAIL = 'admin@example.test';
const OTHER_ROLES = ['asset_manager', 'it_support', 'department_manager', 'employee'];

/** Stands in for ClamAV (SEC-12), so each verdict can be chosen; test-only. */
class FakeScanner implements FileScanner {
  verdict: ScanVerdict = 'clean';
  scanned = 0;

  scan(): Promise<ScanVerdict> {
    this.scanned += 1;
    return Promise.resolve(this.verdict);
  }
}

interface Logo {
  url: string;
  contentType: string;
  sizeBytes: number;
  uploadedAt: string;
}

function keysOf(value: unknown): string[] {
  return typeof value === 'object' && value !== null ? Object.keys(value).sort() : [];
}

/** Checks the exact response shape, then returns it typed. */
function readLogo(body: unknown): Logo {
  expect(keysOf(body)).toEqual(['contentType', 'sizeBytes', 'uploadedAt', 'url']);
  return Object.assign({ url: '', contentType: '', sizeBytes: 0, uploadedAt: '' }, body);
}

describe('organization logo', () => {
  let testApp: TestApp;
  const scanner = new FakeScanner();
  let admin: TestAgent;
  let adminId: string;

  beforeAll(async () => {
    testApp = await createTestApp({}, (builder) =>
      builder.overrideProvider(FILE_SCANNER).useValue(scanner),
    );
  });

  beforeEach(async () => {
    scanner.verdict = 'clean';
    scanner.scanned = 0;
    await resetDatabase(testApp.prisma);
    adminId = (
      await createTestUser(testApp.prisma, { email: ADMIN_EMAIL, roleCodes: ['super_admin'] })
    ).id;
    admin = await signIn(testApp.server, ADMIN_EMAIL);
  });

  afterAll(async () => {
    await testApp.app.close();
  });

  function upload(agent: TestAgent, bytes: Buffer, name = 'logo.png', contentType = 'image/png') {
    return agent.put(LOGO_PATH).attach('file', bytes, { filename: name, contentType });
  }

  function logoRows() {
    return testApp.prisma.organizationLogo.findMany({ orderBy: { uploadedAt: 'asc' } });
  }

  function auditRows(action: string) {
    return testApp.prisma.auditLog.findMany({ where: { action }, orderBy: { createdAt: 'asc' } });
  }

  describe('with no logo set', () => {
    it('reports no logo to a signed-out visitor', async () => {
      const response = await request(testApp.server).get(BRANDING_PATH);

      expect(response.status).toBe(200);
      expect(response.body).toEqual({ logo: null });
    });

    it('answers 404 for the logo image', async () => {
      const response = await request(testApp.server).get(LOGO_PATH);

      expect(response.status).toBe(404);
      expect(response.body).toMatchObject({ code: 'NOT_FOUND' });
    });

    it('answers 404 to a removal and audits nothing', async () => {
      const response = await admin.delete(LOGO_PATH);

      expect(response.status).toBe(404);
      expect(await auditRows('settings.logo.remove')).toHaveLength(0);
    });
  });

  describe('PUT /settings/logo', () => {
    it('stores a PNG, scans it, audits it and serves it to signed-out visitors', async () => {
      const bytes = samplePng(256);

      const response = await upload(admin, bytes);

      expect(response.status).toBe(200);
      const logo = readLogo(response.body);
      expect(logo).toMatchObject({ contentType: 'image/png', sizeBytes: 256 });
      expect(logo.url).toMatch(/^\/api\/v1\/settings\/logo\?v=[0-9a-f]{16}$/);
      expect(scanner.scanned).toBe(1);

      const branding = await request(testApp.server).get(BRANDING_PATH);
      expect(branding.body).toEqual({ logo });

      const image = await request(testApp.server).get(logo.url).buffer(true);
      expect(image.status).toBe(200);
      expect(Buffer.from(image.body as Buffer).equals(bytes)).toBe(true);
      expect(image.headers['content-type']).toBe('image/png');
      expect(image.headers['x-content-type-options']).toBe('nosniff');
      expect(image.headers['content-security-policy']).toBe("default-src 'none'");
      expect(image.headers['cross-origin-resource-policy']).toBe('same-origin');
      expect(image.headers['cache-control']).toBe('no-cache');

      const rows = await logoRows();
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ uploadedById: adminId, removedAt: null });
      const audits = await auditRows('settings.logo.upload');
      expect(audits).toHaveLength(1);
      expect(audits[0]).toMatchObject({
        actorId: adminId,
        entityType: 'organization_logo',
        entityId: rows[0]?.id,
        outcome: 'SUCCESS',
        metadata: { contentType: 'image/png', sizeBytes: 256, replacedLogoId: null },
      });
    });

    it('replaces the logo, keeping the old row for history', async () => {
      await upload(admin, samplePng());
      const jpeg = sampleJpeg(128);

      const response = await upload(admin, jpeg, 'logo.jpg', 'image/jpeg');

      expect(response.status).toBe(200);
      expect(readLogo(response.body).contentType).toBe('image/jpeg');
      const [old, current] = await logoRows();
      expect(old).toMatchObject({ removedById: adminId });
      expect(old?.removedAt).toBeInstanceOf(Date);
      expect(current).toMatchObject({ contentType: 'image/jpeg', removedAt: null });
      const image = await request(testApp.server).get(LOGO_PATH).buffer(true);
      expect(Buffer.from(image.body as Buffer).equals(jpeg)).toBe(true);
      const audits = await auditRows('settings.logo.upload');
      expect(audits[1]).toMatchObject({
        metadata: expect.objectContaining({ replacedLogoId: old?.id }) as unknown,
      });
    });

    it('accepts a logo of exactly 512 KB', async () => {
      const response = await upload(admin, samplePng(MAX_LOGO_BYTES));

      expect(response.status).toBe(200);
    });

    it('refuses a logo over 512 KB with 413 and stores nothing', async () => {
      const response = await upload(admin, samplePng(MAX_LOGO_BYTES + 1));

      expect(response.status).toBe(413);
      expect(response.body).toMatchObject({ code: 'PAYLOAD_TOO_LARGE' });
      expect(await logoRows()).toHaveLength(0);
    });

    it.each([
      [
        'an SVG',
        Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script/></svg>'),
        'image/svg+xml',
      ],
      ['a PDF', samplePdf(), 'application/pdf'],
      ['text named as a PNG', Buffer.from('not an image'), 'image/png'],
      ['an empty file', Buffer.alloc(0), 'image/png'],
      ['a 15-pixel-wide PNG', samplePng(0, { width: 15, height: 64 }), 'image/png'],
      ['a 2049-pixel-tall JPEG', sampleJpeg(0, { width: 64, height: 2049 }), 'image/jpeg'],
      [
        'a decompression bomb',
        samplePng(0, { width: 0x7fffffff, height: 0x7fffffff }),
        'image/png',
      ],
    ])('refuses %s with UNSUPPORTED_FILE before scanning', async (_label, bytes, type) => {
      const response = await upload(admin, bytes, 'logo.png', type);

      expect(response.status).toBe(400);
      expect(response.body).toMatchObject({ code: 'UNSUPPORTED_FILE' });
      expect(scanner.scanned).toBe(0);
      expect(await logoRows()).toHaveLength(0);
    });

    it('refuses a request with no file, two files or an extra field', async () => {
      const none = await admin.put(LOGO_PATH);
      const two = await admin
        .put(LOGO_PATH)
        .attach('file', samplePng(), 'a.png')
        .attach('file', samplePng(), 'b.png');
      const extra = await admin
        .put(LOGO_PATH)
        .field('uploadedById', adminId)
        .attach('file', samplePng(), 'a.png');

      expect([none.status, two.status, extra.status]).toEqual([400, 400, 400]);
      expect(none.body).toMatchObject({ code: 'FILE_REQUIRED' });
      expect(await logoRows()).toHaveLength(0);
    });

    it('rejects an infected file with 422, keeps the current logo and audits the failure', async () => {
      await upload(admin, samplePng());
      scanner.verdict = 'infected';

      const response = await upload(admin, samplePng(99));

      expect(response.status).toBe(422);
      expect(response.body).toMatchObject({ code: 'FILE_REJECTED' });
      const rows = await logoRows();
      expect(rows).toHaveLength(1);
      expect(rows[0]?.removedAt).toBeNull();
      const audits = await auditRows('settings.logo.upload');
      expect(audits[1]).toMatchObject({
        outcome: 'FAILURE',
        metadata: { reason: 'FILE_REJECTED' },
      });
    });

    it('fails closed with 503 when the scanner gives no verdict', async () => {
      scanner.verdict = 'unavailable';

      const response = await upload(admin, samplePng());

      expect(response.status).toBe(503);
      expect(response.body).toMatchObject({ code: 'SCAN_UNAVAILABLE' });
      expect(await logoRows()).toHaveLength(0);
    });
  });

  describe('DELETE /settings/logo', () => {
    it('removes the logo, keeps its row and audits it', async () => {
      await upload(admin, samplePng());

      const response = await admin.delete(LOGO_PATH);

      expect(response.status).toBe(204);
      expect((await request(testApp.server).get(BRANDING_PATH)).body).toEqual({ logo: null });
      expect((await request(testApp.server).get(LOGO_PATH)).status).toBe(404);
      const rows = await logoRows();
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ removedById: adminId });
      const audits = await auditRows('settings.logo.remove');
      expect(audits).toHaveLength(1);
      expect(audits[0]).toMatchObject({ actorId: adminId, entityId: rows[0]?.id });
    });
  });

  describe('access control', () => {
    it('refuses a signed-out caller with 401 for upload and removal', async () => {
      await upload(admin, samplePng());
      const anonymous = request.agent(testApp.server);

      const put = await upload(anonymous, samplePng(80));
      const remove = await anonymous.delete(LOGO_PATH);

      expect([put.status, remove.status]).toEqual([401, 401]);
      const rows = await logoRows();
      expect(rows).toHaveLength(1);
      expect(rows[0]?.removedAt).toBeNull();
    });

    it.each(OTHER_ROLES)('refuses %s with 403 for upload and removal', async (role) => {
      await upload(admin, samplePng());
      const email = `${role.replace(/_/g, '-')}@example.test`;
      await createTestUser(testApp.prisma, { email, roleCodes: [role] });
      const agent = await signIn(testApp.server, email);

      const put = await upload(agent, samplePng(80));
      const remove = await agent.delete(LOGO_PATH);

      expect([put.status, remove.status]).toEqual([403, 403]);
      expect(scanner.scanned).toBe(1);
      const rows = await logoRows();
      expect(rows).toHaveLength(1);
      expect(rows[0]?.removedAt).toBeNull();
    });

    it('lets any signed-in role read the branding and the image', async () => {
      await upload(admin, samplePng());
      await createTestUser(testApp.prisma, { email: 'emp@example.test' });
      const employee = await signIn(testApp.server, 'emp@example.test');

      expect((await employee.get(BRANDING_PATH)).status).toBe(200);
      expect((await employee.get(LOGO_PATH)).status).toBe(200);
    });
  });

  describe('database constraints', () => {
    const base = () => ({
      content: new Uint8Array(samplePng()),
      contentType: 'image/png',
      sizeBytes: samplePng().length,
      sha256: 'a'.repeat(64),
      uploadedById: adminId,
    });

    it('refuses a second current logo', async () => {
      await testApp.prisma.organizationLogo.create({ data: base() });

      await expect(testApp.prisma.organizationLogo.create({ data: base() })).rejects.toThrow();
    });

    it.each([
      ['an SVG content type', { contentType: 'image/svg+xml' }],
      ['a size that does not match the bytes', { sizeBytes: 1 }],
      [
        'a size over 512 KB',
        { content: new Uint8Array(samplePng(MAX_LOGO_BYTES + 1)), sizeBytes: MAX_LOGO_BYTES + 1 },
      ],
      ['a malformed hash', { sha256: 'not-a-hash' }],
      ['a removal time without a remover', { removedAt: new Date() }],
    ])('refuses %s', async (_label, change) => {
      await expect(
        testApp.prisma.organizationLogo.create({ data: { ...base(), ...change } }),
      ).rejects.toThrow();
    });
  });
});
