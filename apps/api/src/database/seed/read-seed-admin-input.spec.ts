import { readSeedAdminInput } from './read-seed-admin-input';

// Synthetic values only; none of these is a real credential.
const EMAIL = 'admin@example.test';
const PASSWORD = 'synthetic-Passphrase-01';

describe('readSeedAdminInput', () => {
  it('returns the email and password when both are valid', () => {
    expect(readSeedAdminInput({ SEED_ADMIN_EMAIL: EMAIL, SEED_ADMIN_PASSWORD: PASSWORD })).toEqual({
      email: EMAIL,
      password: PASSWORD,
    });
  });

  it('normalises the email: trims whitespace and lowercases', () => {
    const input = readSeedAdminInput({
      SEED_ADMIN_EMAIL: '  Admin@Example.TEST ',
      SEED_ADMIN_PASSWORD: PASSWORD,
    });

    expect(input.email).toBe(EMAIL);
  });

  it('does not alter the password, including surrounding spaces', () => {
    const password = '  spaced synthetic pass  ';

    expect(
      readSeedAdminInput({ SEED_ADMIN_EMAIL: EMAIL, SEED_ADMIN_PASSWORD: password }).password,
    ).toBe(password);
  });

  it.each([undefined, '', '   '])('requires the email (value: %p)', (email) => {
    expect(() =>
      readSeedAdminInput({ SEED_ADMIN_EMAIL: email, SEED_ADMIN_PASSWORD: PASSWORD }),
    ).toThrow('SEED_ADMIN_EMAIL is required');
  });

  it.each(['not-an-email', 'two@@example.test', 'no-domain@', 'a b@example.test', 'x@nodot'])(
    'rejects malformed email %s',
    (email) => {
      expect(() =>
        readSeedAdminInput({ SEED_ADMIN_EMAIL: email, SEED_ADMIN_PASSWORD: PASSWORD }),
      ).toThrow('SEED_ADMIN_EMAIL must be a valid email address');
    },
  );

  it('rejects an email longer than 254 characters', () => {
    const email = `${'a'.repeat(250)}@example.test`;

    expect(() =>
      readSeedAdminInput({ SEED_ADMIN_EMAIL: email, SEED_ADMIN_PASSWORD: PASSWORD }),
    ).toThrow('SEED_ADMIN_EMAIL must be a valid email address');
  });

  it.each([undefined, ''])('requires the password (value: %p)', (password) => {
    expect(() =>
      readSeedAdminInput({ SEED_ADMIN_EMAIL: EMAIL, SEED_ADMIN_PASSWORD: password }),
    ).toThrow('SEED_ADMIN_PASSWORD is required');
  });

  it('enforces the password length boundaries', () => {
    const read = (password: string): unknown =>
      readSeedAdminInput({ SEED_ADMIN_EMAIL: EMAIL, SEED_ADMIN_PASSWORD: password });

    expect(() => read('a'.repeat(11))).toThrow('SEED_ADMIN_PASSWORD must be between 12 and 128');
    expect(() => read('a'.repeat(12))).not.toThrow();
    expect(() => read('a'.repeat(128))).not.toThrow();
    expect(() => read('a'.repeat(129))).toThrow('SEED_ADMIN_PASSWORD must be between 12 and 128');
  });

  it('never includes the password in an error message', () => {
    const shortPassword = 'short-pass';
    let message = '';

    try {
      readSeedAdminInput({ SEED_ADMIN_EMAIL: EMAIL, SEED_ADMIN_PASSWORD: shortPassword });
    } catch (error: unknown) {
      message = error instanceof Error ? error.message : '';
    }

    expect(message).toContain('SEED_ADMIN_PASSWORD');
    expect(message).not.toContain(shortPassword);
  });
});
