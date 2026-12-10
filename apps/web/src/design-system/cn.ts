/** Joins class names, skipping empty values. Variants are designed not to conflict. */
export function cn(...parts: readonly (string | false | null | undefined)[]): string {
  return parts.filter((part) => typeof part === 'string' && part !== '').join(' ');
}
