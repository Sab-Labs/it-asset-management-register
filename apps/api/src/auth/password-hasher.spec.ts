import { argon2Sync } from 'node:crypto';
import { hashPassword, MAX_PASSWORD_LENGTH, verifyPassword } from './password-hasher';

// Synthetic values only; none of these is a real credential.
const PASSWORD = 'synthetic-Passphrase-01';

describe('hashPassword', () => {
  it('produces an Argon2id PHC string with the expected parameters', async () => {
    const hash = await hashPassword(PASSWORD);

    expect(hash).toMatch(
      /^\$argon2id\$v=19\$m=19456,t=2,p=1\$[A-Za-z0-9+/]{22}\$[A-Za-z0-9+/]{43}$/,
    );
  });

  it('never contains the password', async () => {
    const hash = await hashPassword(PASSWORD);

    expect(hash).not.toContain(PASSWORD);
  });

  it('uses a fresh salt, so the same password hashes differently each time', async () => {
    const [first, second] = await Promise.all([hashPassword(PASSWORD), hashPassword(PASSWORD)]);

    expect(first).not.toBe(second);
  });

  it('rejects an empty password', async () => {
    await expect(hashPassword('')).rejects.toThrow('Password must not be empty');
  });

  it('accepts the maximum length and rejects one character more', async () => {
    await expect(hashPassword('a'.repeat(MAX_PASSWORD_LENGTH))).resolves.toContain('$argon2id$');
    await expect(hashPassword('a'.repeat(MAX_PASSWORD_LENGTH + 1))).rejects.toThrow(
      'Password must be at most 128 characters',
    );
  });
});

describe('verifyPassword', () => {
  let storedHash: string;

  beforeAll(async () => {
    storedHash = await hashPassword(PASSWORD);
  });

  it('accepts the correct password', async () => {
    await expect(verifyPassword(PASSWORD, storedHash)).resolves.toBe(true);
  });

  it('rejects a wrong password, including one that differs only by case', async () => {
    await expect(verifyPassword('synthetic-Passphrase-02', storedHash)).resolves.toBe(false);
    await expect(verifyPassword(PASSWORD.toLowerCase(), storedHash)).resolves.toBe(false);
  });

  it('rejects empty and over-length passwords without hashing them', async () => {
    await expect(verifyPassword('', storedHash)).resolves.toBe(false);
    await expect(verifyPassword('a'.repeat(MAX_PASSWORD_LENGTH + 1), storedHash)).resolves.toBe(
      false,
    );
  });

  it('treats differently composed Unicode forms of the same password as equal', async () => {
    const composed = 'café-synthetic-pass';
    const decomposed = 'café-synthetic-pass';
    const hash = await hashPassword(composed);

    await expect(verifyPassword(decomposed, hash)).resolves.toBe(true);
  });

  it('rejects a hash whose digest was altered', async () => {
    // Change the first digest character: every bit of it is significant, unlike the last one.
    const parts = storedHash.split('$');
    const digest = parts[5] ?? '';
    parts[5] = (digest.startsWith('A') ? 'B' : 'A') + digest.slice(1);

    await expect(verifyPassword(PASSWORD, parts.join('$'))).resolves.toBe(false);
  });

  it('rejects a hash whose salt was altered', async () => {
    const parts = storedHash.split('$');
    parts[4] = 'AAAAAAAAAAAAAAAAAAAAAA';

    await expect(verifyPassword(PASSWORD, parts.join('$'))).resolves.toBe(false);
  });

  it.each([
    ['empty string', ''],
    ['plain text', PASSWORD],
    ['another algorithm', '$argon2i$v=19$m=19456,t=2,p=1$AAAAAAAAAAAAAAAAAAAAAA$' + 'A'.repeat(43)],
    ['bcrypt hash', '$2b$12$' + 'A'.repeat(53)],
    ['wrong version', '$argon2id$v=16$m=19456,t=2,p=1$AAAAAAAAAAAAAAAAAAAAAA$' + 'A'.repeat(43)],
    ['missing digest', '$argon2id$v=19$m=19456,t=2,p=1$AAAAAAAAAAAAAAAAAAAAAA$'],
    [
      'trailing data',
      '$argon2id$v=19$m=19456,t=2,p=1$AAAAAAAAAAAAAAAAAAAAAA$' + 'A'.repeat(43) + '$x',
    ],
  ])('rejects a malformed stored hash: %s', async (_label, malformed) => {
    await expect(verifyPassword(PASSWORD, malformed)).resolves.toBe(false);
  });

  it.each([
    ['memory above the cap', 'm=262145,t=2,p=1'],
    ['memory below the Argon2 minimum', 'm=7,t=2,p=1'],
    ['zero passes', 'm=19456,t=0,p=1'],
    ['passes above the cap', 'm=19456,t=11,p=1'],
    ['zero lanes', 'm=19456,t=2,p=0'],
    ['lanes above the cap', 'm=19456,t=2,p=5'],
  ])('rejects out-of-bounds cost parameters: %s', async (_label, cost) => {
    const hash = `$argon2id$v=19$${cost}$AAAAAAAAAAAAAAAAAAAAAA$${'A'.repeat(43)}`;

    await expect(verifyPassword(PASSWORD, hash)).resolves.toBe(false);
  });

  it('verifies a hash created with other in-bounds parameters', async () => {
    // Stored hashes carry their own parameters, so raising the defaults later
    // must not lock out users whose hashes were created earlier.
    const salt = Buffer.alloc(16, 7);
    const digest = argon2Sync('argon2id', {
      message: Buffer.from(PASSWORD, 'utf8'),
      nonce: salt,
      memory: 8192,
      passes: 3,
      parallelism: 1,
      tagLength: 32,
    });
    const encode = (value: Buffer): string => value.toString('base64').replace(/=+$/, '');
    const hash = `$argon2id$v=19$m=8192,t=3,p=1$${encode(salt)}$${encode(digest)}`;

    await expect(verifyPassword(PASSWORD, hash)).resolves.toBe(true);
    await expect(verifyPassword('synthetic-Passphrase-02', hash)).resolves.toBe(false);
  });
});
