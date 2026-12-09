import { isCrossOriginWrite } from './origin-check.middleware';

const WEB_ORIGIN = 'https://assets.example.test';

describe('isCrossOriginWrite', () => {
  it.each(['GET', 'HEAD', 'OPTIONS', 'get'])('never refuses safe method %s', (method) => {
    expect(isCrossOriginWrite(method, 'https://evil.example.test', 'cross-site', WEB_ORIGIN)).toBe(
      false,
    );
  });

  it.each(['POST', 'PUT', 'PATCH', 'DELETE'])('allows %s from the web origin', (method) => {
    expect(isCrossOriginWrite(method, WEB_ORIGIN, 'same-origin', WEB_ORIGIN)).toBe(false);
  });

  it('allows a write with no Origin header, as sent by server-side callers', () => {
    expect(isCrossOriginWrite('POST', undefined, undefined, WEB_ORIGIN)).toBe(false);
  });

  it.each([
    'https://evil.example.test',
    'https://assets.example.test.evil.test',
    'http://assets.example.test',
    'https://assets.example.test:8443',
    'null',
    '',
  ])('refuses a write from origin "%s"', (origin) => {
    expect(isCrossOriginWrite('POST', origin, undefined, WEB_ORIGIN)).toBe(true);
  });

  it('refuses a write the browser marks as cross-site even without an Origin header', () => {
    expect(isCrossOriginWrite('POST', undefined, 'cross-site', WEB_ORIGIN)).toBe(true);
  });
});
