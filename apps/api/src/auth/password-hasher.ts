import { argon2, randomBytes, timingSafeEqual } from 'node:crypto';

/** Longest password accepted. Bounds the work an attacker can force by sending huge inputs. */
export const MAX_PASSWORD_LENGTH = 128;

const ARGON2_VERSION = 19;
const SALT_BYTES = 16;
const HASH_BYTES = 32;

// OWASP Password Storage Cheat Sheet minimum for Argon2id: 19 MiB memory, 2 passes, 1 lane.
const MEMORY_KIB = 19456;
const PASSES = 2;
const PARALLELISM = 1;

// Upper bounds accepted when verifying a stored hash. A hash claiming more than this is
// treated as invalid, so a tampered row cannot be used to exhaust memory or CPU.
const MAX_MEMORY_KIB = 262144;
const MAX_PASSES = 10;
const MAX_PARALLELISM = 4;

const PHC_PATTERN =
  /^\$argon2id\$v=(\d{1,3})\$m=(\d{1,7}),t=(\d{1,2}),p=(\d{1,2})\$([A-Za-z0-9+/]{11,86})\$([A-Za-z0-9+/]{22,172})$/;

interface Argon2Cost {
  readonly memoryKib: number;
  readonly passes: number;
  readonly parallelism: number;
}

interface ParsedHash extends Argon2Cost {
  readonly salt: Buffer;
  readonly hash: Buffer;
}

function deriveKey(
  password: string,
  salt: Buffer,
  cost: Argon2Cost,
  length: number,
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    argon2(
      'argon2id',
      {
        // NFC so the same password typed on different keyboards produces the same bytes.
        message: Buffer.from(password.normalize('NFC'), 'utf8'),
        nonce: salt,
        memory: cost.memoryKib,
        passes: cost.passes,
        parallelism: cost.parallelism,
        tagLength: length,
      },
      (error, derivedKey) => {
        if (error) {
          reject(error);
          return;
        }
        resolve(derivedKey);
      },
    );
  });
}

function encodeBase64(value: Buffer): string {
  return value.toString('base64').replace(/=+$/, '');
}

function parseHash(storedHash: string): ParsedHash | undefined {
  const match = PHC_PATTERN.exec(storedHash);
  if (!match) {
    return undefined;
  }
  const [, version, memory, passes, parallelism, salt, hash] = match;
  if (
    version === undefined ||
    memory === undefined ||
    passes === undefined ||
    parallelism === undefined ||
    salt === undefined ||
    hash === undefined
  ) {
    return undefined;
  }
  const parsed: ParsedHash = {
    memoryKib: Number(memory),
    passes: Number(passes),
    parallelism: Number(parallelism),
    salt: Buffer.from(salt, 'base64'),
    hash: Buffer.from(hash, 'base64'),
  };
  const isWithinBounds =
    Number(version) === ARGON2_VERSION &&
    parsed.memoryKib >= 8 * parsed.parallelism &&
    parsed.memoryKib <= MAX_MEMORY_KIB &&
    parsed.passes >= 1 &&
    parsed.passes <= MAX_PASSES &&
    parsed.parallelism >= 1 &&
    parsed.parallelism <= MAX_PARALLELISM;
  return isWithinBounds ? parsed : undefined;
}

/**
 * Hashes a password with Argon2id and a fresh random salt.
 * Returns a PHC-format string that carries its own parameters.
 */
export async function hashPassword(password: string): Promise<string> {
  if (password.length === 0) {
    throw new Error('Password must not be empty');
  }
  if (password.length > MAX_PASSWORD_LENGTH) {
    throw new Error(`Password must be at most ${String(MAX_PASSWORD_LENGTH)} characters`);
  }
  const salt = randomBytes(SALT_BYTES);
  const cost: Argon2Cost = { memoryKib: MEMORY_KIB, passes: PASSES, parallelism: PARALLELISM };
  const hash = await deriveKey(password, salt, cost, HASH_BYTES);
  return [
    '',
    'argon2id',
    `v=${String(ARGON2_VERSION)}`,
    `m=${String(MEMORY_KIB)},t=${String(PASSES)},p=${String(PARALLELISM)}`,
    encodeBase64(salt),
    encodeBase64(hash),
  ].join('$');
}

/**
 * Checks a password against a stored hash in constant time.
 * Fails closed: a malformed, out-of-bounds or unverifiable hash returns false.
 */
export async function verifyPassword(password: string, storedHash: string): Promise<boolean> {
  if (password.length === 0 || password.length > MAX_PASSWORD_LENGTH) {
    return false;
  }
  const parsed = parseHash(storedHash);
  if (!parsed) {
    return false;
  }
  try {
    const candidate = await deriveKey(password, parsed.salt, parsed, parsed.hash.length);
    return candidate.length === parsed.hash.length && timingSafeEqual(candidate, parsed.hash);
  } catch {
    return false;
  }
}
