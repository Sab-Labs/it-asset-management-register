export const MIN_PASSWORD_LENGTH = 12;
export const MAX_PASSWORD_LENGTH = 128;

/** Early feedback only. The API applies the full policy, including the common-password list. */
export function checkNewPassword(password: string, confirmation: string): string | undefined {
  if (password.length < MIN_PASSWORD_LENGTH || password.length > MAX_PASSWORD_LENGTH) {
    return `Use ${String(MIN_PASSWORD_LENGTH)} to ${String(MAX_PASSWORD_LENGTH)} characters.`;
  }
  if (password !== confirmation) return 'The two passwords do not match.';
  return undefined;
}

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';

/** A random temporary password for an administrator to hand over out of band. */
export function generateTemporaryPassword(length = 16): string {
  const limit = 256 - (256 % ALPHABET.length);
  let result = '';
  while (result.length < length) {
    const bytes = crypto.getRandomValues(new Uint8Array(length * 2));
    for (const byte of bytes) {
      // Rejecting the top of the range keeps every character equally likely.
      if (byte < limit && result.length < length) result += ALPHABET.charAt(byte % ALPHABET.length);
    }
  }
  return result;
}
