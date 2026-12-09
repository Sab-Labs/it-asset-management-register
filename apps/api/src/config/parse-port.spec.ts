import { parsePort } from './parse-port';

describe('parsePort', () => {
  it('returns the default when the value is missing or blank', () => {
    expect(parsePort(undefined, 3001)).toBe(3001);
    expect(parsePort('', 3001)).toBe(3001);
    expect(parsePort('   ', 3001)).toBe(3001);
  });

  it('parses a valid port, ignoring surrounding whitespace', () => {
    expect(parsePort('8080', 3001)).toBe(8080);
    expect(parsePort(' 8080 ', 3001)).toBe(8080);
  });

  it('accepts the boundary values', () => {
    expect(parsePort('1', 3001)).toBe(1);
    expect(parsePort('65535', 3001)).toBe(65535);
  });

  it.each(['abc', '80a', '-1', '3.5', '0x50', '1e3'])('rejects non-numeric value %s', (value) => {
    expect(() => parsePort(value, 3001)).toThrow('API_PORT must be a whole number');
  });

  it.each(['0', '65536', '99999999'])('rejects out-of-range value %s', (value) => {
    expect(() => parsePort(value, 3001)).toThrow('API_PORT must be between 1 and 65535');
  });
});
