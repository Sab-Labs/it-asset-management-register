import { MAX_PASSWORD_LENGTH } from './password-hasher';

export const MIN_PASSWORD_LENGTH = 12;

const MIN_EMAIL_NAME_LENGTH_CHECKED = 4;

// Long passwords that still appear in breach lists. Published top-10,000 lists contain almost
// nothing of 12 or more characters, so this short list plus the pattern checks below does the
// work a bundled list would. Compared in lowercase.
const COMMON_LONG_PASSWORDS = new Set([
  '123456789012',
  '1234567890123',
  '012345678901',
  '1234567890ab',
  '1q2w3e4r5t6y',
  '1qaz2wsx3edc',
  'qwertyuiop12',
  'qwertyuiop123',
  'qwerty123456',
  'qwertyqwerty',
  'password1234',
  'password12345',
  'password123456',
  'passwordpassword',
  'password@123',
  'passw0rd1234',
  'p@ssw0rd1234',
  'p@ssword1234',
  'admin1234567',
  'adminadminadmin',
  'administrator',
  'administrator1',
  'changeme1234',
  'changemechangeme',
  'welcome12345',
  'welcome123456',
  'letmein12345',
  'iloveyou1234',
  'iloveyouiloveyou',
  'trustno1trustno1',
  'abc123abc123',
  'abcd12345678',
  'abcdefgh1234',
  'asdfghjkl123',
  'zaq12wsxcde3',
  'correcthorsebatterystaple',
]);

/** "aaaaaaaaaaaa", "abcabcabcabc", "121212121212": one short unit repeated end to end. */
function isRepeatedUnit(password: string): boolean {
  return /^(.{1,4})\1+$/.test(password);
}

/** "abcdefghijkl", "lkjihgfedcba": every character one step from the previous one. */
function isSequence(password: string): boolean {
  const codes = Array.from(password, (character) => character.codePointAt(0) ?? 0);
  const steps = codes.slice(1).map((code, index) => code - (codes[index] ?? 0));
  return steps.every((step) => step === 1) || steps.every((step) => step === -1);
}

/**
 * Returns why a new password is not acceptable, or undefined when it is.
 * Length and known-weak checks only: no composition rules.
 */
export function findPasswordPolicyViolation(password: string, email: string): string | undefined {
  if (password.length < MIN_PASSWORD_LENGTH) {
    return `Password must be at least ${String(MIN_PASSWORD_LENGTH)} characters`;
  }
  if (password.length > MAX_PASSWORD_LENGTH) {
    return `Password must be at most ${String(MAX_PASSWORD_LENGTH)} characters`;
  }
  const lowered = password.toLowerCase();
  if (COMMON_LONG_PASSWORDS.has(lowered) || isRepeatedUnit(lowered) || isSequence(lowered)) {
    return 'Password is too common or too easy to guess';
  }
  const emailName = email.split('@')[0]?.toLowerCase() ?? '';
  if (emailName.length >= MIN_EMAIL_NAME_LENGTH_CHECKED && lowered.includes(emailName)) {
    return 'Password must not contain your email name';
  }
  return undefined;
}
