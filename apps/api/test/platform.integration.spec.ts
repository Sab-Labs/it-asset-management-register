import request from 'supertest';
import {
  createTestApp,
  createTestUser,
  resetDatabase,
  signIn,
  WEB_ORIGIN,
} from './support/test-app';
import type { TestApp } from './support/test-app';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

describe('platform behaviour shared by every endpoint', () => {
  let testApp: TestApp;

  beforeAll(async () => {
    testApp = await createTestApp();
  });

  beforeEach(async () => {
    await resetDatabase(testApp.prisma);
  });

  afterAll(async () => {
    await testApp.app.close();
  });

  describe('deny by default', () => {
    it('refuses an endpoint that declares nothing when there is no session', async () => {
      const response = await request(testApp.server).get('/api/v1/probe/authenticated');

      expect(response.status).toBe(401);
      expect(response.body).toMatchObject({ code: 'UNAUTHENTICATED' });
    });

    it('never hands a handler a missing caller, even on a public endpoint', async () => {
      const response = await request(testApp.server).get('/api/v1/probe/public-with-current-user');

      expect(response.status).toBe(401);
    });

    it('allows the same endpoint with a session', async () => {
      const user = await createTestUser(testApp.prisma, { email: 'person@example.test' });
      const agent = await signIn(testApp.server, user.email);

      const response = await agent.get('/api/v1/probe/authenticated');

      expect(response.status).toBe(200);
      expect(response.body).toEqual({ userId: user.id });
    });
  });

  describe('permissions', () => {
    it.each([
      ['super_admin', 200],
      ['asset_manager', 200],
      ['it_support', 403],
      ['department_manager', 403],
      ['employee', 403],
    ])('role %s gets %i from an endpoint requiring users.read', async (roleCode, status) => {
      const user = await createTestUser(testApp.prisma, {
        email: `${roleCode}@example.test`,
        roleCodes: [roleCode],
      });
      const agent = await signIn(testApp.server, user.email);

      const response = await agent.get('/api/v1/probe/users-read');

      expect(response.status).toBe(status);
      if (status === 403) {
        expect(response.body).toMatchObject({ code: 'FORBIDDEN' });
      }
    });

    it('refuses a user with no role at all', async () => {
      const user = await createTestUser(testApp.prisma, {
        email: 'norole@example.test',
        roleCodes: [],
      });
      const agent = await signIn(testApp.server, user.email);

      expect((await agent.get('/api/v1/probe/users-read')).status).toBe(403);
    });

    it('applies a role removal on the very next request', async () => {
      const user = await createTestUser(testApp.prisma, {
        email: 'manager@example.test',
        roleCodes: ['asset_manager'],
      });
      const agent = await signIn(testApp.server, user.email);
      expect((await agent.get('/api/v1/probe/users-read')).status).toBe(200);

      await testApp.prisma.userRole.deleteMany({ where: { userId: user.id } });

      expect((await agent.get('/api/v1/probe/users-read')).status).toBe(403);
    });
  });

  describe('error contract', () => {
    it('returns code, message and a trace id that matches the response header', async () => {
      const response = await request(testApp.server).get('/api/v1/does-not-exist');

      expect(response.status).toBe(404);
      expect(response.body).toEqual({
        code: 'NOT_FOUND',
        message: 'Not found',
        traceId: expect.stringMatching(UUID) as string,
      });
      expect(response.headers['x-request-id']).toBe((response.body as { traceId: string }).traceId);
    });

    it('ignores a trace id supplied by the client', async () => {
      const response = await request(testApp.server)
        .get('/api/v1/health')
        .set('X-Request-Id', 'client-chosen');

      expect(response.headers['x-request-id']).toMatch(UUID);
    });

    it('hides the details of an unexpected failure', async () => {
      const user = await createTestUser(testApp.prisma, { email: 'person@example.test' });
      const agent = await signIn(testApp.server, user.email);

      const response = await agent.get('/api/v1/probe/crash');

      expect(response.status).toBe(500);
      expect(response.body).toEqual({
        code: 'INTERNAL_ERROR',
        message: 'Something went wrong',
        traceId: expect.stringMatching(UUID) as string,
      });
      expect(response.text).not.toMatch(/synthetic failure|secret|\.ts|\bat\s/);
    });

    it('reports malformed JSON as a 400 without parser internals', async () => {
      const user = await createTestUser(testApp.prisma, { email: 'person@example.test' });
      const agent = await signIn(testApp.server, user.email);

      const response = await agent
        .post('/api/v1/probe/write')
        .set('Content-Type', 'application/json')
        .send('{"note": ');

      expect(response.status).toBe(400);
      expect(response.body).toMatchObject({ code: 'BAD_REQUEST' });
      expect(response.text).not.toMatch(/Unexpected|position|JSON\.parse/);
    });

    it('rejects unknown fields instead of dropping them', async () => {
      const user = await createTestUser(testApp.prisma, { email: 'person@example.test' });
      const agent = await signIn(testApp.server, user.email);

      const response = await agent.post('/api/v1/probe/write').send({ note: 'x', isAdmin: true });

      expect(response.status).toBe(400);
      expect(response.body).toMatchObject({
        code: 'VALIDATION_FAILED',
        details: ['property isAdmin should not exist'],
      });
    });

    it('rejects a body over the size limit', async () => {
      const user = await createTestUser(testApp.prisma, { email: 'person@example.test' });
      const agent = await signIn(testApp.server, user.email);

      const response = await agent.post('/api/v1/probe/write').send({ note: 'x'.repeat(150_000) });

      expect(response.status).toBe(413);
      expect(response.body).toMatchObject({ code: 'PAYLOAD_TOO_LARGE' });
    });
  });

  describe('cross-origin protection', () => {
    it('refuses a write from another origin before it reaches the handler', async () => {
      const user = await createTestUser(testApp.prisma, { email: 'person@example.test' });
      const agent = await signIn(testApp.server, user.email);

      const response = await agent
        .post('/api/v1/probe/write')
        .set('Origin', 'https://evil.example.test')
        .send({ note: 'x' });

      expect(response.status).toBe(403);
      expect(response.body).toMatchObject({ code: 'ORIGIN_NOT_ALLOWED' });
    });

    it('accepts a write from the web origin', async () => {
      const user = await createTestUser(testApp.prisma, { email: 'person@example.test' });
      const agent = await signIn(testApp.server, user.email);

      const response = await agent
        .post('/api/v1/probe/write')
        .set('Origin', WEB_ORIGIN)
        .send({ note: 'x' });

      expect(response.status).toBe(201);
    });

    it('does not grant CORS access to another origin', async () => {
      const response = await request(testApp.server)
        .options('/api/v1/auth/login')
        .set('Origin', 'https://evil.example.test')
        .set('Access-Control-Request-Method', 'POST');

      expect(response.headers['access-control-allow-origin']).not.toBe('https://evil.example.test');
      expect(response.headers['access-control-allow-origin']).not.toBe('*');
    });
  });

  describe('response headers', () => {
    it('sends hardening headers and does not advertise the framework', async () => {
      const response = await request(testApp.server).get('/api/v1/health');

      expect(response.headers['x-content-type-options']).toBe('nosniff');
      expect(response.headers['content-security-policy']).toContain("default-src 'none'");
      expect(response.headers['x-powered-by']).toBeUndefined();
    });
  });

  describe('API documentation', () => {
    it('documents the auth endpoints when enabled', async () => {
      const response = await request(testApp.server).get('/api/docs-json');

      expect(response.status).toBe(200);
      const paths = Object.keys((response.body as { paths: Record<string, unknown> }).paths);
      expect(paths).toEqual(
        expect.arrayContaining([
          '/api/v1/auth/login',
          '/api/v1/auth/refresh',
          '/api/v1/auth/logout',
          '/api/v1/auth/me',
          '/api/v1/auth/change-password',
        ]),
      );
    });

    it('is not served when disabled', async () => {
      const disabled = await createTestApp({ isSwaggerEnabled: false });
      try {
        expect((await request(disabled.server).get('/api/docs-json')).status).toBe(404);
        expect((await request(disabled.server).get('/api/docs')).status).toBe(404);
      } finally {
        await disabled.app.close();
      }
    });
  });

  describe('rate limiting', () => {
    it('returns 429 once the strict limit on login is exceeded', async () => {
      const limited = await createTestApp({ strictRateLimitPerMinute: 2 });
      try {
        const attempt = (): Promise<request.Response> =>
          request(limited.server)
            .post('/api/v1/auth/login')
            .send({ email: 'nobody@example.test', password: 'synthetic-wrong-pass' });

        expect((await attempt()).status).toBe(401);
        expect((await attempt()).status).toBe(401);
        const third = await attempt();

        expect(third.status).toBe(429);
        expect(third.body).toMatchObject({ code: 'RATE_LIMITED' });
      } finally {
        await limited.app.close();
      }
    });

    it('does not apply the strict limit to ordinary endpoints', async () => {
      const limited = await createTestApp({ strictRateLimitPerMinute: 2 });
      try {
        for (let index = 0; index < 5; index += 1) {
          expect((await request(limited.server).get('/api/v1/health')).status).toBe(200);
        }
      } finally {
        await limited.app.close();
      }
    });
  });
});
