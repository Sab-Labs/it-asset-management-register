import { describe, expect, it } from 'vitest';
import { checkNewPassword, generateTemporaryPassword } from './password-rules';

describe('checkNewPassword', () => {
  it('accepts a matching password of 12 to 128 characters', () => {
    expect(checkNewPassword('a'.repeat(12), 'a'.repeat(12))).toBeUndefined();
    expect(checkNewPassword('a'.repeat(128), 'a'.repeat(128))).toBeUndefined();
  });

  it.each([11, 129])('refuses a length of %i', (length) => {
    const password = 'a'.repeat(length);
    expect(checkNewPassword(password, password)).toMatch(/12 to 128/);
  });

  it('refuses a confirmation that does not match', () => {
    expect(checkNewPassword('synthetic-Pass-01', 'synthetic-Pass-02')).toMatch(/do not match/);
  });
});

describe('generateTemporaryPassword', () => {
  it('has the requested length and only unambiguous characters', () => {
    const password = generateTemporaryPassword(20);
    expect(password).toHaveLength(20);
    expect(password).toMatch(/^[A-HJ-NP-Za-km-z2-9]+$/);
  });

  it('defaults to 16 characters, which meets the policy minimum', () => {
    expect(generateTemporaryPassword()).toHaveLength(16);
  });

  it('differs between calls', () => {
    expect(generateTemporaryPassword()).not.toBe(generateTemporaryPassword());
  });
});
