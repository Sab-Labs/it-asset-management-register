import { findPasswordPolicyViolation } from './password-policy';

// Synthetic values only; none of these is a real credential.
const EMAIL = 'jordan.lee@example.test';

describe('findPasswordPolicyViolation', () => {
  it.each(['synthetic-Passphrase-01', 'four random plain words', 'a'.repeat(6) + 'zq8!kd'])(
    'accepts "%s"',
    (password) => {
      expect(findPasswordPolicyViolation(password, EMAIL)).toBeUndefined();
    },
  );

  it('enforces the minimum length boundary', () => {
    expect(findPasswordPolicyViolation('k7#mQ2x9Lp!', EMAIL)).toBe(
      'Password must be at least 12 characters',
    );
    expect(findPasswordPolicyViolation('k7#mQ2x9Lp!w', EMAIL)).toBeUndefined();
  });

  it('enforces the maximum length boundary', () => {
    const base = 'k7#mQ2x9Lp!w';

    expect(findPasswordPolicyViolation(base + 'z'.repeat(115) + 'q', EMAIL)).toBeUndefined();
    expect(findPasswordPolicyViolation(base + 'z'.repeat(116) + 'q', EMAIL)).toBe(
      'Password must be at most 128 characters',
    );
  });

  it.each(['password1234', 'PASSWORD1234', 'Qwerty123456', 'correcthorsebatterystaple'])(
    'rejects common password "%s" regardless of letter case',
    (password) => {
      expect(findPasswordPolicyViolation(password, EMAIL)).toBe(
        'Password is too common or too easy to guess',
      );
    },
  );

  it.each(['aaaaaaaaaaaa', 'abcabcabcabc', '121212121212', 'XyXyXyXyXyXy'])(
    'rejects repeated unit "%s"',
    (password) => {
      expect(findPasswordPolicyViolation(password, EMAIL)).toBe(
        'Password is too common or too easy to guess',
      );
    },
  );

  it.each(['abcdefghijkl', 'lkjihgfedcba', 'ABCDEFGHIJKLM'])(
    'rejects sequence "%s"',
    (password) => {
      expect(findPasswordPolicyViolation(password, EMAIL)).toBe(
        'Password is too common or too easy to guess',
      );
    },
  );

  it('rejects a password containing the email name, in any letter case', () => {
    expect(findPasswordPolicyViolation('xx-Jordan.Lee-2026', EMAIL)).toBe(
      'Password must not contain your email name',
    );
  });

  it('ignores a very short email name, which would match by accident', () => {
    expect(findPasswordPolicyViolation('k7#mQ2x9Lp!w-abc', 'abc@example.test')).toBeUndefined();
  });
});
