import { resolve } from 'node:path';
import { readAppConfig } from './app-config';

// Synthetic values only; none of these is a real credential.
const VALID = {
  DATABASE_URL: 'postgresql://user:synthetic@127.0.0.1:5432/db',
  JWT_ACCESS_SECRET: 'synthetic-secret-synthetic-secret-01',
  WEB_ORIGIN: 'http://localhost:3000',
};

describe('readAppConfig', () => {
  it('returns secure defaults for a minimal valid environment', () => {
    expect(readAppConfig(VALID)).toEqual({
      isProduction: false,
      port: 3001,
      databaseUrl: VALID.DATABASE_URL,
      webOrigin: 'http://localhost:3000',
      jwtAccessSecret: VALID.JWT_ACCESS_SECRET,
      accessTokenTtlSeconds: 900,
      refreshTokenTtlSeconds: 604800,
      isCookieSecure: true,
      isSwaggerEnabled: true,
      trustProxy: 'loopback',
      rateLimitPerMinute: 120,
      strictRateLimitPerMinute: 10,
      uploadDir: resolve('var/uploads'),
      isNotificationJobEnabled: true,
    });
  });

  it('turns Swagger off by default in production', () => {
    const config = readAppConfig({
      ...VALID,
      NODE_ENV: 'production',
      UPLOAD_DIR: resolve('/srv/uploads'),
    });

    expect(config.isProduction).toBe(true);
    expect(config.isSwaggerEnabled).toBe(false);
  });

  it('reads explicit overrides', () => {
    const config = readAppConfig({
      ...VALID,
      API_PORT: '4000',
      COOKIE_SECURE: 'false',
      SWAGGER_ENABLED: 'FALSE',
      TRUST_PROXY: '1',
      RATE_LIMIT_PER_MINUTE: '500',
      STRICT_RATE_LIMIT_PER_MINUTE: '3',
      UPLOAD_DIR: resolve('/srv/synthetic-uploads'),
      NOTIFICATION_JOB_ENABLED: 'false',
    });

    expect(config).toMatchObject({
      port: 4000,
      isCookieSecure: false,
      isSwaggerEnabled: false,
      trustProxy: '1',
      rateLimitPerMinute: 500,
      strictRateLimitPerMinute: 3,
      uploadDir: resolve('/srv/synthetic-uploads'),
      isNotificationJobEnabled: false,
    });
  });

  it('requires an absolute UPLOAD_DIR in production (DOC-2)', () => {
    const production = { ...VALID, NODE_ENV: 'production', COOKIE_SECURE: 'true' };

    expect(() => readAppConfig(production)).toThrow('UPLOAD_DIR is required in production');
    expect(() => readAppConfig({ ...production, UPLOAD_DIR: 'relative/uploads' })).toThrow(
      'UPLOAD_DIR must be an absolute path',
    );
    expect(readAppConfig({ ...production, UPLOAD_DIR: resolve('/srv/uploads') }).uploadDir).toBe(
      resolve('/srv/uploads'),
    );
  });

  it.each([
    ['DATABASE_URL', { DATABASE_URL: undefined }, 'DATABASE_URL is required'],
    ['short secret', { JWT_ACCESS_SECRET: 'too-short' }, 'JWT_ACCESS_SECRET must be at least 32'],
    ['missing secret', { JWT_ACCESS_SECRET: undefined }, 'JWT_ACCESS_SECRET must be at least 32'],
    ['missing origin', { WEB_ORIGIN: ' ' }, 'WEB_ORIGIN is required'],
    [
      'origin with path',
      { WEB_ORIGIN: 'http://localhost:3000/app' },
      'WEB_ORIGIN must be an origin',
    ],
    ['origin with trailing slash', { WEB_ORIGIN: 'http://localhost:3000/' }, 'WEB_ORIGIN must be'],
    ['non-http origin', { WEB_ORIGIN: 'ftp://localhost' }, 'WEB_ORIGIN must be an origin'],
    ['unparseable origin', { WEB_ORIGIN: 'not a url' }, 'WEB_ORIGIN must be an origin'],
    ['bad port', { API_PORT: 'abc' }, 'API_PORT must be a whole number'],
    ['bad boolean', { COOKIE_SECURE: 'yes' }, 'COOKIE_SECURE must be "true" or "false"'],
    ['zero limit', { RATE_LIMIT_PER_MINUTE: '0' }, 'RATE_LIMIT_PER_MINUTE must be a whole number'],
    ['text limit', { STRICT_RATE_LIMIT_PER_MINUTE: 'many' }, 'STRICT_RATE_LIMIT_PER_MINUTE must'],
  ])('rejects %s', (_label, override, message) => {
    expect(() => readAppConfig({ ...VALID, ...override })).toThrow(message);
  });

  it('refuses insecure cookies in production', () => {
    expect(() =>
      readAppConfig({ ...VALID, NODE_ENV: 'production', COOKIE_SECURE: 'false' }),
    ).toThrow('COOKIE_SECURE cannot be "false" in production');
  });

  it('reports every problem at once and never echoes a value', () => {
    const secret = 'leaky-short';
    let message = '';

    try {
      readAppConfig({ JWT_ACCESS_SECRET: secret, API_PORT: '99999999' });
    } catch (error: unknown) {
      message = error instanceof Error ? error.message : '';
    }

    expect(message).toContain('DATABASE_URL is required');
    expect(message).toContain('JWT_ACCESS_SECRET');
    expect(message).toContain('WEB_ORIGIN is required');
    expect(message).toContain('API_PORT');
    expect(message).not.toContain(secret);
  });
});
