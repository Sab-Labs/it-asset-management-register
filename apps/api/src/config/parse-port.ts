const MIN_PORT = 1;
const MAX_PORT = 65535;

/**
 * Parses a TCP port from an environment value.
 * Fails at startup on an invalid value instead of silently falling back.
 */
export function parsePort(
  value: string | undefined,
  defaultPort: number,
  name = 'API_PORT',
): number {
  if (value === undefined || value.trim() === '') {
    return defaultPort;
  }
  const trimmed = value.trim();
  if (!/^\d+$/.test(trimmed)) {
    throw new Error(`${name} must be a whole number`);
  }
  const port = Number(trimmed);
  if (port < MIN_PORT || port > MAX_PORT) {
    throw new Error(`${name} must be between ${String(MIN_PORT)} and ${String(MAX_PORT)}`);
  }
  return port;
}
