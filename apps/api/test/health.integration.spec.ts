import request from 'supertest';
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
