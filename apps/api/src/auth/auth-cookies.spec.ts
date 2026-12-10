import { buildAccessCookieOptions, buildRefreshCookieOptions, readCookie } from './auth-cookies';

const CONFIG = { isCookieSecure: true, accessTokenTtlSeconds: 900, refreshTokenTtlSeconds: 604800 };

function requestWithCookies(cookies: unknown): { cookies: unknown } {
  return { cookies };
}

describe('session cookie options', () => {
  it('marks the access cookie HttpOnly, Secure and SameSite=Strict for the whole site', () => {
    expect(buildAccessCookieOptions(CONFIG)).toEqual({
      httpOnly: true,
      sameSite: 'strict',
      secure: true,
      path: '/',
      maxAge: 900_000,
    });
  });

  it('limits the refresh cookie to the auth endpoints', () => {
    expect(buildRefreshCookieOptions(CONFIG)).toEqual({
      httpOnly: true,
      sameSite: 'strict',
      secure: true,
      path: '/api/v1/auth',
      maxAge: 604_800_000,
    });
  });

  it('drops Secure only when configuration says so, and keeps the other protections', () => {
    const options = buildAccessCookieOptions({ ...CONFIG, isCookieSecure: false });

    expect(options).toMatchObject({ httpOnly: true, sameSite: 'strict', secure: false });
  });
});

describe('readCookie', () => {
  it('returns the named cookie', () => {
    expect(readCookie(requestWithCookies({ itam_access: 'value' }), 'itam_access')).toBe('value');
  });

  it.each([
    ['no cookie object', undefined],
    ['null cookies', null],
    ['missing name', { other: 'x' }],
    ['empty value', { itam_access: '' }],
    ['non-text value', { itam_access: { nested: true } }],
  ])('returns undefined for %s', (_label, cookies) => {
    expect(readCookie(requestWithCookies(cookies), 'itam_access')).toBeUndefined();
  });

  it('never reads inherited members as cookies', () => {
    expect(readCookie(requestWithCookies({}), 'constructor')).toBeUndefined();
    expect(
      readCookie(requestWithCookies(Object.create({ itam_access: 'inherited' })), 'itam_access'),
    ).toBeUndefined();
  });
});
