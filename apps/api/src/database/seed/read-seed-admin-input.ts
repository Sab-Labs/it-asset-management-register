import { MAX_PASSWORD_LENGTH } from '../../auth/password-hasher';

export const MIN_PASSWORD_LENGTH = 12;
const MAX_EMAIL_LENGTH = 254;
// Deliberately simple shape check: one @, no whitespace, a dot in the domain.
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export interface SeedAdminInput {
  readonly email: string;
  readonly password: string;
}

/**
 * Reads the first Super Admin's credentials from the environment.
 * There is no default: a missing or invalid value stops the seed. Error messages name
 * the variable and never include its value.
 */
export function readSeedAdminInput(
  environment: Readonly<Record<string, string | undefined>>,
): SeedAdminInput {
  const email = environment['SEED_ADMIN_EMAIL']?.trim().toLowerCase();
  const password = environment['SEED_ADMIN_PASSWORD'];

  if (email === undefined || email === '') {
    throw new Error('SEED_ADMIN_EMAIL is required');
  }
  if (email.length > MAX_EMAIL_LENGTH || !EMAIL_PATTERN.test(email)) {
    throw new Error('SEED_ADMIN_EMAIL must be a valid email address');
  }
  if (password === undefined || password === '') {
    throw new Error('SEED_ADMIN_PASSWORD is required');
  }
  if (password.length < MIN_PASSWORD_LENGTH || password.length > MAX_PASSWORD_LENGTH) {
    throw new Error(
      `SEED_ADMIN_PASSWORD must be between ${String(MIN_PASSWORD_LENGTH)} and ${String(MAX_PASSWORD_LENGTH)} characters`,
    );
  }
  return { email, password };
}
