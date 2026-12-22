import { isAbsolute, resolve } from 'node:path';
import { parsePort } from './parse-port';

export const APP_CONFIG = Symbol('APP_CONFIG');

const DEFAULT_API_PORT = 3001;
const MIN_JWT_SECRET_BYTES = 32;
const ACCESS_TOKEN_TTL_SECONDS = 15 * 60;
const REFRESH_TOKEN_TTL_SECONDS = 7 * 24 * 60 * 60;
const DEFAULT_RATE_LIMIT_PER_MINUTE = 120;
const DEFAULT_STRICT_RATE_LIMIT_PER_MINUTE = 10;
/** clamd's standard TCP port. */
const DEFAULT_CLAMAV_PORT = 3310;
const LOCAL_CLAMAV_HOST = '127.0.0.1';

/** Azure Blob Storage (Azurite locally) for document bytes (STO-1, STO-3). */
export interface AzureBlobStorageConfig {
  readonly driver: 'azure-blob';
  /** The account's Blob endpoint, such as https://<account>.blob.core.windows.net. */
  readonly endpoint: string;
  readonly accountName: string;
  /** Shared key, base64. A secret: never logged or echoed. */
  readonly accountKey: string;
  /** Container names are `<prefix>-<kind>`, one private container per document kind. */
  readonly containerPrefix: string;
}

/** Where document bytes are stored. The filesystem is the default. */
export type DocumentStorageConfig = { readonly driver: 'filesystem' } | AzureBlobStorageConfig;

const DEFAULT_CONTAINER_PREFIX = 'itam';
/** Azure account names: 3–24 lower-case letters and digits. */
const STORAGE_ACCOUNT_NAME = /^[a-z0-9]{3,24}$/;
/**
 * 1–43 lower-case letters, digits and single hyphens, starting and ending with a letter or
 * digit, so that `<prefix>-maintenance-reports`, the longest name, fits Azure's 63 characters.
 */
const CONTAINER_PREFIX = /^(?=.{1,43}$)[a-z0-9](?:[a-z0-9]|-(?=[a-z0-9]))*$/;
const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/;
const MIN_STORAGE_KEY_BYTES = 32;

export interface AppConfig {
  readonly isProduction: boolean;
  readonly port: number;
  readonly databaseUrl: string;
  /** The only browser origin allowed to call the API. */
  readonly webOrigin: string;
  readonly jwtAccessSecret: string;
  readonly accessTokenTtlSeconds: number;
  readonly refreshTokenTtlSeconds: number;
  readonly isCookieSecure: boolean;
  readonly isSwaggerEnabled: boolean;
  /** Express "trust proxy" setting, so the client IP is read from the proxy in front of the API. */
  readonly trustProxy: string;
  readonly rateLimitPerMinute: number;
  /** Applies to credential endpoints such as login. */
  readonly strictRateLimitPerMinute: number;
  /** Which DocumentStore holds uploaded bytes; filesystem by default. */
  readonly documentStorage: DocumentStorageConfig;
  /** Absolute folder for uploaded document bytes, outside the web root (DOC-2). */
  readonly uploadDir: string;
  /** The daily warranty and AMC expiry job (NOT-3); off in tests, which run it directly. */
  readonly isNotificationJobEnabled: boolean;
  /** The ClamAV daemon that scans uploads (SEC-12); a local one outside production. */
  readonly clamavHost: string;
  readonly clamavPort: number;
  /** Rescans quarantined uploads every few minutes (DOC-3); off in tests, which run it directly. */
  readonly isDocumentRescanEnabled: boolean;
}

type Environment = Readonly<Record<string, string | undefined>>;

function readBoolean(
  environment: Environment,
  name: string,
  defaultValue: boolean,
  problems: string[],
): boolean {
  const value = environment[name]?.trim().toLowerCase();
  if (value === undefined || value === '') {
    return defaultValue;
  }
  if (value === 'true') {
    return true;
  }
  if (value === 'false') {
    return false;
  }
  problems.push(`${name} must be "true" or "false"`);
  return defaultValue;
}

function readPositiveInteger(
  environment: Environment,
  name: string,
  defaultValue: number,
  problems: string[],
): number {
  const value = environment[name]?.trim();
  if (value === undefined || value === '') {
    return defaultValue;
  }
  if (!/^\d{1,6}$/.test(value) || Number(value) < 1) {
    problems.push(`${name} must be a whole number of at least 1`);
    return defaultValue;
  }
  return Number(value);
}

function readOrigin(environment: Environment, problems: string[]): string {
  const value = environment['WEB_ORIGIN']?.trim();
  if (value === undefined || value === '') {
    problems.push('WEB_ORIGIN is required');
    return '';
  }
  try {
    const url = new URL(value);
    const isHttp = url.protocol === 'http:' || url.protocol === 'https:';
    // An origin is scheme + host + port only; anything else is a configuration mistake.
    if (!isHttp || url.origin !== value) {
      problems.push('WEB_ORIGIN must be an origin such as https://assets.example.test');
    }
  } catch {
    problems.push('WEB_ORIGIN must be an origin such as https://assets.example.test');
  }
  return value;
}

function readBlobEndpoint(
  environment: Environment,
  isProduction: boolean,
  problems: string[],
): string {
  const name = 'AZURE_STORAGE_BLOB_ENDPOINT';
  const value = environment[name]?.trim();
  if (value === undefined || value === '') {
    problems.push(`${name} is required for the azure-blob store`);
    return '';
  }
  const invalid = `${name} must be an http(s) URL with no credentials, query or fragment`;
  try {
    const url = new URL(value);
    const isHttp = url.protocol === 'http:' || url.protocol === 'https:';
    // The key travels separately; a URL carrying credentials or a SAS token is a mistake.
    if (
      !isHttp ||
      url.username !== '' ||
      url.password !== '' ||
      url.search !== '' ||
      url.hash !== ''
    ) {
      problems.push(invalid);
    } else if (isProduction && url.protocol !== 'https:') {
      problems.push(`${name} must use https in production`);
    }
  } catch {
    problems.push(invalid);
  }
  return value.replace(/\/+$/, '');
}

function readAccountKey(environment: Environment, problems: string[]): string {
  const name = 'AZURE_STORAGE_ACCOUNT_KEY';
  const value = environment[name]?.trim() ?? '';
  if (value === '') {
    problems.push(`${name} is required for the azure-blob store`);
  } else if (!BASE64.test(value) || Buffer.from(value, 'base64').length < MIN_STORAGE_KEY_BYTES) {
    problems.push(`${name} must be base64 of at least ${String(MIN_STORAGE_KEY_BYTES)} bytes`);
  }
  return value;
}

function readAzureBlobStorage(
  environment: Environment,
  isProduction: boolean,
  problems: string[],
): AzureBlobStorageConfig {
  const endpoint = readBlobEndpoint(environment, isProduction, problems);

  const accountName = environment['AZURE_STORAGE_ACCOUNT_NAME']?.trim() ?? '';
  if (accountName === '') {
    problems.push('AZURE_STORAGE_ACCOUNT_NAME is required for the azure-blob store');
  } else if (!STORAGE_ACCOUNT_NAME.test(accountName)) {
    problems.push('AZURE_STORAGE_ACCOUNT_NAME must be 3 to 24 lower-case letters and digits');
  }

  const accountKey = readAccountKey(environment, problems);

  const prefixValue = environment['AZURE_STORAGE_CONTAINER_PREFIX']?.trim();
  const containerPrefix =
    prefixValue === undefined || prefixValue === '' ? DEFAULT_CONTAINER_PREFIX : prefixValue;
  if (!CONTAINER_PREFIX.test(containerPrefix)) {
    problems.push(
      'AZURE_STORAGE_CONTAINER_PREFIX must be 1 to 43 lower-case letters, digits and single hyphens',
    );
  }

  return { driver: 'azure-blob', endpoint, accountName, accountKey, containerPrefix };
}

function readDocumentStorage(
  environment: Environment,
  isProduction: boolean,
  problems: string[],
): DocumentStorageConfig {
  const value = environment['DOCUMENT_STORAGE_DRIVER']?.trim().toLowerCase();
  if (value === undefined || value === '' || value === 'filesystem') {
    return { driver: 'filesystem' };
  }
  if (value === 'azure-blob') {
    return readAzureBlobStorage(environment, isProduction, problems);
  }
  // Fail closed: an unknown store must not quietly fall back to the filesystem.
  problems.push('DOCUMENT_STORAGE_DRIVER must be "filesystem" or "azure-blob"');
  return { driver: 'filesystem' };
}

function readUploadDir(
  environment: Environment,
  isUploadDirRequired: boolean,
  problems: string[],
): string {
  const value = environment['UPLOAD_DIR']?.trim();
  if (value === undefined || value === '') {
    if (isUploadDirRequired) {
      problems.push('UPLOAD_DIR is required in production');
    }
    // Development and tests: a git-ignored folder under the working directory.
    return resolve('var/uploads');
  }
  if (!isAbsolute(value)) {
    problems.push('UPLOAD_DIR must be an absolute path');
  }
  return resolve(value);
}

function readClamavHost(
  environment: Environment,
  isProduction: boolean,
  problems: string[],
): string {
  const value = environment['CLAMAV_HOST']?.trim();
  if (value === undefined || value === '') {
    // Production names its scanner explicitly; a wrong guess would quarantine every upload.
    if (isProduction) {
      problems.push('CLAMAV_HOST is required in production');
    }
    return LOCAL_CLAMAV_HOST;
  }
  return value;
}

function readClamavPort(environment: Environment, problems: string[]): number {
  try {
    return parsePort(environment['CLAMAV_PORT'], DEFAULT_CLAMAV_PORT, 'CLAMAV_PORT');
  } catch (error: unknown) {
    problems.push(error instanceof Error ? error.message : 'CLAMAV_PORT is invalid');
    return DEFAULT_CLAMAV_PORT;
  }
}

/**
 * Reads and validates all configuration at startup. Every problem is reported at once,
 * by variable name and never by value, and the API refuses to start.
 */
export function readAppConfig(environment: Environment): AppConfig {
  const problems: string[] = [];
  const isProduction = environment['NODE_ENV'] === 'production';

  let port = DEFAULT_API_PORT;
  try {
    port = parsePort(environment['API_PORT'], DEFAULT_API_PORT);
  } catch (error: unknown) {
    problems.push(error instanceof Error ? error.message : 'API_PORT is invalid');
  }

  const databaseUrl = environment['DATABASE_URL'] ?? '';
  if (databaseUrl === '') {
    problems.push('DATABASE_URL is required');
  }

  const jwtAccessSecret = environment['JWT_ACCESS_SECRET'] ?? '';
  if (Buffer.byteLength(jwtAccessSecret, 'utf8') < MIN_JWT_SECRET_BYTES) {
    problems.push(`JWT_ACCESS_SECRET must be at least ${String(MIN_JWT_SECRET_BYTES)} bytes`);
  }

  const webOrigin = readOrigin(environment, problems);

  const isCookieSecure = readBoolean(environment, 'COOKIE_SECURE', true, problems);
  if (isProduction && !isCookieSecure) {
    problems.push('COOKIE_SECURE cannot be "false" in production');
  }

  const isSwaggerEnabled = readBoolean(environment, 'SWAGGER_ENABLED', !isProduction, problems);
  const rateLimitPerMinute = readPositiveInteger(
    environment,
    'RATE_LIMIT_PER_MINUTE',
    DEFAULT_RATE_LIMIT_PER_MINUTE,
    problems,
  );
  const strictRateLimitPerMinute = readPositiveInteger(
    environment,
    'STRICT_RATE_LIMIT_PER_MINUTE',
    DEFAULT_STRICT_RATE_LIMIT_PER_MINUTE,
    problems,
  );

  const documentStorage = readDocumentStorage(environment, isProduction, problems);
  // Production needs an explicit folder only when the filesystem holds the documents.
  const uploadDir = readUploadDir(
    environment,
    isProduction && documentStorage.driver === 'filesystem',
    problems,
  );
  const isNotificationJobEnabled = readBoolean(
    environment,
    'NOTIFICATION_JOB_ENABLED',
    true,
    problems,
  );

  const clamavHost = readClamavHost(environment, isProduction, problems);
  const clamavPort = readClamavPort(environment, problems);
  const isDocumentRescanEnabled = readBoolean(
    environment,
    'DOCUMENT_RESCAN_ENABLED',
    true,
    problems,
  );

  if (problems.length > 0) {
    throw new Error(`Invalid configuration: ${problems.join('; ')}`);
  }

  return {
    isProduction,
    port,
    databaseUrl,
    webOrigin,
    jwtAccessSecret,
    accessTokenTtlSeconds: ACCESS_TOKEN_TTL_SECONDS,
    refreshTokenTtlSeconds: REFRESH_TOKEN_TTL_SECONDS,
    isCookieSecure,
    isSwaggerEnabled,
    trustProxy: environment['TRUST_PROXY']?.trim() || 'loopback',
    rateLimitPerMinute,
    strictRateLimitPerMinute,
    documentStorage,
    uploadDir,
    isNotificationJobEnabled,
    clamavHost,
    clamavPort,
    isDocumentRescanEnabled,
  };
}
