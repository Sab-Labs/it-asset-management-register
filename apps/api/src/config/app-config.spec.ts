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
      documentStorage: { driver: 'filesystem' },
      uploadDir: resolve('var/uploads'),
      isNotificationJobEnabled: true,
      clamavHost: '127.0.0.1',
      clamavPort: 3310,
      isDocumentRescanEnabled: true,
    });
  });

  it('turns Swagger off by default in production', () => {
    const config = readAppConfig({
      ...VALID,
      NODE_ENV: 'production',
      UPLOAD_DIR: resolve('/srv/uploads'),
      CLAMAV_HOST: 'clamav.internal.example.test',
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
      CLAMAV_HOST: 'scanner.example.test',
      CLAMAV_PORT: '13310',
      DOCUMENT_RESCAN_ENABLED: 'false',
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
      clamavHost: 'scanner.example.test',
      clamavPort: 13310,
      isDocumentRescanEnabled: false,
    });
  });

  it('requires an absolute UPLOAD_DIR in production (DOC-2)', () => {
    const production = {
      ...VALID,
      NODE_ENV: 'production',
      COOKIE_SECURE: 'true',
      CLAMAV_HOST: 'clamav.internal.example.test',
    };

    expect(() => readAppConfig(production)).toThrow('UPLOAD_DIR is required in production');
    expect(() => readAppConfig({ ...production, UPLOAD_DIR: 'relative/uploads' })).toThrow(
      'UPLOAD_DIR must be an absolute path',
    );
    expect(readAppConfig({ ...production, UPLOAD_DIR: resolve('/srv/uploads') }).uploadDir).toBe(
      resolve('/srv/uploads'),
    );
  });

  it('requires the malware scanner to be named in production (SEC-12)', () => {
    const production = {
      ...VALID,
      NODE_ENV: 'production',
      UPLOAD_DIR: resolve('/srv/uploads'),
    };

    expect(() => readAppConfig(production)).toThrow('CLAMAV_HOST is required in production');
    expect(() => readAppConfig({ ...production, CLAMAV_HOST: ' ' })).toThrow(
      'CLAMAV_HOST is required in production',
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
    ['bad scanner port', { CLAMAV_PORT: '70000' }, 'CLAMAV_PORT must be between 1 and 65535'],
    ['text scanner port', { CLAMAV_PORT: 'clamd' }, 'CLAMAV_PORT must be a whole number'],
    ['bad rescan switch', { DOCUMENT_RESCAN_ENABLED: 'on' }, 'DOCUMENT_RESCAN_ENABLED must be'],
    ['bad boolean', { COOKIE_SECURE: 'yes' }, 'COOKIE_SECURE must be "true" or "false"'],
    ['zero limit', { RATE_LIMIT_PER_MINUTE: '0' }, 'RATE_LIMIT_PER_MINUTE must be a whole number'],
    ['text limit', { STRICT_RATE_LIMIT_PER_MINUTE: 'many' }, 'STRICT_RATE_LIMIT_PER_MINUTE must'],
  ])('rejects %s', (_label, override, message) => {
    expect(() => readAppConfig({ ...VALID, ...override })).toThrow(message);
  });

  describe('document storage', () => {
    // Synthetic values only: an account name, a 64-byte key of repeated bytes, a local endpoint.
    const AZURE = {
      DOCUMENT_STORAGE_DRIVER: 'azure-blob',
      AZURE_STORAGE_BLOB_ENDPOINT: 'http://127.0.0.1:10000/itamsynthetic',
      AZURE_STORAGE_ACCOUNT_NAME: 'itamsynthetic',
      AZURE_STORAGE_ACCOUNT_KEY: Buffer.alloc(64, 7).toString('base64'),
    };

    function problemsOf(environment: Record<string, string | undefined>): string {
      try {
        readAppConfig(environment);
      } catch (error: unknown) {
        return error instanceof Error ? error.message : '';
      }
      throw new Error('Expected the configuration to be refused');
    }

    it.each([['FILESYSTEM'], [' filesystem '], ['']])(
      'reads %j as the filesystem store',
      (value) => {
        expect(readAppConfig({ ...VALID, DOCUMENT_STORAGE_DRIVER: value }).documentStorage).toEqual(
          {
            driver: 'filesystem',
          },
        );
      },
    );

    it('ignores Azure settings while the filesystem store is chosen', () => {
      // Every Azure setting present, but the driver says filesystem.
      expect(
        readAppConfig({ ...VALID, ...AZURE, DOCUMENT_STORAGE_DRIVER: 'filesystem' })
          .documentStorage,
      ).toEqual({
        driver: 'filesystem',
      });
    });

    it('reads the Azure Blob store, with "itam" as the default container prefix', () => {
      expect(readAppConfig({ ...VALID, ...AZURE }).documentStorage).toEqual({
        driver: 'azure-blob',
        endpoint: 'http://127.0.0.1:10000/itamsynthetic',
        accountName: 'itamsynthetic',
        accountKey: AZURE.AZURE_STORAGE_ACCOUNT_KEY,
        containerPrefix: 'itam',
      });
    });

    it('accepts an HTTPS endpoint and a custom prefix in production, without UPLOAD_DIR', () => {
      const config = readAppConfig({
        ...VALID,
        ...AZURE,
        NODE_ENV: 'production',
        CLAMAV_HOST: 'clamav',
        AZURE_STORAGE_BLOB_ENDPOINT: 'https://itamsynthetic.blob.core.windows.net',
        AZURE_STORAGE_CONTAINER_PREFIX: 'itam-prod2',
      });

      expect(config.documentStorage).toMatchObject({
        driver: 'azure-blob',
        endpoint: 'https://itamsynthetic.blob.core.windows.net',
        containerPrefix: 'itam-prod2',
      });
    });

    it('still requires UPLOAD_DIR in production for the filesystem store', () => {
      expect(problemsOf({ ...VALID, NODE_ENV: 'production', CLAMAV_HOST: 'clamav' })).toContain(
        'UPLOAD_DIR is required in production',
      );
    });

    it('refuses a plain-HTTP endpoint in production', () => {
      expect(
        problemsOf({ ...VALID, ...AZURE, NODE_ENV: 'production', CLAMAV_HOST: 'clamav' }),
      ).toContain('AZURE_STORAGE_BLOB_ENDPOINT must use https in production');
    });

    it.each([
      [
        'no endpoint',
        { AZURE_STORAGE_BLOB_ENDPOINT: ' ' },
        'AZURE_STORAGE_BLOB_ENDPOINT is required',
      ],
      [
        'an unparseable endpoint',
        { AZURE_STORAGE_BLOB_ENDPOINT: 'not a url' },
        'AZURE_STORAGE_BLOB_ENDPOINT must be',
      ],
      [
        'a non-HTTP endpoint',
        { AZURE_STORAGE_BLOB_ENDPOINT: 'ftp://127.0.0.1/x' },
        'AZURE_STORAGE_BLOB_ENDPOINT must be',
      ],
      [
        'credentials in the endpoint',
        { AZURE_STORAGE_BLOB_ENDPOINT: 'http://user:pass@127.0.0.1:10000/a' },
        'AZURE_STORAGE_BLOB_ENDPOINT must be',
      ],
      [
        'a query in the endpoint',
        { AZURE_STORAGE_BLOB_ENDPOINT: 'http://127.0.0.1:10000/a?sv=x' },
        'AZURE_STORAGE_BLOB_ENDPOINT must be',
      ],
      [
        'no account name',
        { AZURE_STORAGE_ACCOUNT_NAME: undefined },
        'AZURE_STORAGE_ACCOUNT_NAME is required',
      ],
      [
        'an upper-case account name',
        { AZURE_STORAGE_ACCOUNT_NAME: 'ItamLocal' },
        'AZURE_STORAGE_ACCOUNT_NAME must be',
      ],
      [
        'a short account name',
        { AZURE_STORAGE_ACCOUNT_NAME: 'ab' },
        'AZURE_STORAGE_ACCOUNT_NAME must be',
      ],
      [
        'no account key',
        { AZURE_STORAGE_ACCOUNT_KEY: '' },
        'AZURE_STORAGE_ACCOUNT_KEY is required',
      ],
      [
        'a short key',
        { AZURE_STORAGE_ACCOUNT_KEY: Buffer.alloc(16, 7).toString('base64') },
        'AZURE_STORAGE_ACCOUNT_KEY must be',
      ],
      [
        'a prefix with capitals',
        { AZURE_STORAGE_CONTAINER_PREFIX: 'Itam' },
        'AZURE_STORAGE_CONTAINER_PREFIX must be',
      ],
      [
        'a prefix starting with a hyphen',
        { AZURE_STORAGE_CONTAINER_PREFIX: '-itam' },
        'AZURE_STORAGE_CONTAINER_PREFIX must be',
      ],
      [
        'a prefix with a double hyphen',
        { AZURE_STORAGE_CONTAINER_PREFIX: 'it--am' },
        'AZURE_STORAGE_CONTAINER_PREFIX must be',
      ],
      [
        'a prefix too long for a container name',
        { AZURE_STORAGE_CONTAINER_PREFIX: 'a'.repeat(44) },
        'AZURE_STORAGE_CONTAINER_PREFIX must be',
      ],
    ])('refuses %s', (_label, override, message) => {
      expect(problemsOf({ ...VALID, ...AZURE, ...override })).toContain(message);
    });

    it('accepts the longest prefix that still fits every container name', () => {
      expect(
        readAppConfig({ ...VALID, ...AZURE, AZURE_STORAGE_CONTAINER_PREFIX: 'a'.repeat(43) })
          .documentStorage,
      ).toMatchObject({ containerPrefix: 'a'.repeat(43) });
    });

    it('never echoes the account key or an unknown driver', () => {
      const key = 'not-base64-but-secret!!';
      const driver = 's3://synthetic-bucket';

      const badKey = problemsOf({ ...VALID, ...AZURE, AZURE_STORAGE_ACCOUNT_KEY: key });
      const badDriver = problemsOf({ ...VALID, DOCUMENT_STORAGE_DRIVER: driver });

      expect(badKey).toContain('AZURE_STORAGE_ACCOUNT_KEY must be');
      expect(badKey).not.toContain(key);
      expect(badDriver).toContain('DOCUMENT_STORAGE_DRIVER must be "filesystem" or "azure-blob"');
      expect(badDriver).not.toContain(driver);
    });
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
