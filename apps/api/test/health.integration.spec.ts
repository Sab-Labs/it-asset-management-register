import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import request from 'supertest';
import { READINESS_PROBES } from '../src/health/use-cases/check-readiness.use-case';
import { createTestApp } from './support/test-app';
import type { TestApp } from './support/test-app';

describe('GET /api/v1/health', () => {
  let testApp: TestApp;

  beforeAll(async () => {
    testApp = await createTestApp();
  });

  afterAll(async () => {
    await testApp.app.close();
  });

  it('returns 200 with only the liveness status, without a session', async () => {
    const response = await request(testApp.server).get('/api/v1/health');

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ status: 'ok' });
  });

  it('is not served outside the versioned prefix', async () => {
    const response = await request(testApp.server).get('/health');

    expect(response.status).toBe(404);
  });
});

describe('GET /api/v1/health/ready', () => {
  it('returns 200 when the database and upload folder are usable, without a session', async () => {
    const testApp = await createTestApp();
    try {
      const response = await request(testApp.server).get('/api/v1/health/ready');

      expect(response.status).toBe(200);
      expect(response.body).toEqual({ status: 'ok' });
    } finally {
      await testApp.app.close();
    }
  });

  it('returns 503 NOT_READY with only a trace id when the database cannot be reached', async () => {
    const testApp = await createTestApp({}, (builder) =>
      builder.overrideProvider(READINESS_PROBES).useValue({
        pingDatabase: () => Promise.reject(new Error('connect ECONNREFUSED 10.0.0.5:5432')),
        checkUploads: () => Promise.resolve(),
      }),
    );
    try {
      const response = await request(testApp.server).get('/api/v1/health/ready');

      expect(response.status).toBe(503);
      expect(Object.keys(response.body as object).sort()).toEqual(['code', 'message', 'traceId']);
      expect(response.body).toMatchObject({
        code: 'NOT_READY',
        message: 'The service is not ready',
      });
      expect(JSON.stringify(response.body)).not.toContain('10.0.0.5');
    } finally {
      await testApp.app.close();
    }
  });

  it('returns 503 when the upload path is a file, not a folder', async () => {
    const uploadDir = await mkdtemp(join(tmpdir(), 'itam-ready-'));
    const testApp = await createTestApp({ uploadDir });
    try {
      await rm(uploadDir, { recursive: true, force: true });
      await writeFile(uploadDir, 'not a folder');
      const response = await request(testApp.server).get('/api/v1/health/ready');

      expect(response.status).toBe(503);
      expect(response.body).toMatchObject({ code: 'NOT_READY' });
    } finally {
      await testApp.app.close();
      await rm(uploadDir, { recursive: true, force: true });
    }
  });

  it('returns 503 when the upload folder has gone', async () => {
    const uploadDir = await mkdtemp(join(tmpdir(), 'itam-ready-'));
    const testApp = await createTestApp({ uploadDir });
    try {
      await rm(uploadDir, { recursive: true, force: true });
      const response = await request(testApp.server).get('/api/v1/health/ready');

      expect(response.status).toBe(503);
      expect(response.body).toMatchObject({ code: 'NOT_READY' });
    } finally {
      await testApp.app.close();
    }
  });
});
