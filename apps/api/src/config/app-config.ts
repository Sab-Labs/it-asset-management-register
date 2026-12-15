import { isAbsolute, resolve } from 'node:path';
import { parsePort } from './parse-port';

export const APP_CONFIG = Symbol('APP_CONFIG');

const DEFAULT_API_PORT = 3001;
const MIN_JWT_SECRET_BYTES = 32;
const ACCESS_TOKEN_TTL_SECONDS = 15 * 60;
const REFRESH_TOKEN_TTL_SECONDS = 7 * 24 * 60 * 60;
const DEFAULT_RATE_LIMIT_PER_MINUTE = 120;
const DEFAULT_STRICT_RATE_LIMIT_PER_MINUTE = 10;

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
  /** Absolute folder for uploaded document bytes, outside the web root (DOC-2). */
  readonly uploadDir: string;
  /** The daily warranty and AMC expiry job (NOT-3); off in tests, which run it directly. */
  readonly isNotificationJobEnabled: boolean;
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

function readUploadDir(
  environment: Environment,
  isProduction: boolean,
  problems: string[],
): string {
  const value = environment['UPLOAD_DIR']?.trim();
  if (value === undefined || value === '') {
    if (isProduction) {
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

  const uploadDir = readUploadDir(environment, isProduction, problems);
  const isNotificationJobEnabled = readBoolean(
    environment,
    'NOTIFICATION_JOB_ENABLED',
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
    uploadDir,
    isNotificationJobEnabled,
  };
}
