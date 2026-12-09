import { createHmac } from 'node:crypto';
import { JwtService } from '@nestjs/jwt';
import { TokenService } from './token.service';

// Synthetic values only; none of these is a real credential.
const SECRET = 'synthetic-secret-synthetic-secret-01';
const USER_ID = '3f0c6a52-7b1e-4c0a-9d55-2f6d1f0a9b11';

function createJwtService(secret = SECRET, expiresIn = 900): JwtService {
  return new JwtService({
    secret,
    signOptions: { algorithm: 'HS256', expiresIn },
    verifyOptions: { algorithms: ['HS256'] },
  });
}

function encode(value: object): string {
  return Buffer.from(JSON.stringify(value)).toString('base64url');
}

function signManually(header: object, payload: object, secret: string): string {
  const body = `${encode(header)}.${encode(payload)}`;
  const signature = createHmac('sha256', secret).update(body).digest('base64url');
  return `${body}.${signature}`;
}

describe('TokenService', () => {
  const service = new TokenService(createJwtService());
  const futureExpiry = Math.floor(Date.now() / 1000) + 600;

  describe('access tokens', () => {
    it('round-trips the user id and token version', async () => {
      const token = await service.signAccessToken({ userId: USER_ID, tokenVersion: 3 });

      await expect(service.verifyAccessToken(token)).resolves.toEqual({
        userId: USER_ID,
        tokenVersion: 3,
      });
    });

    it.each([undefined, '', 'not-a-jwt', 'a.b.c'])('rejects malformed token %p', async (token) => {
      await expect(service.verifyAccessToken(token)).resolves.toBeUndefined();
    });

    it('rejects a token whose payload was altered', async () => {
      const token = await service.signAccessToken({ userId: USER_ID, tokenVersion: 0 });
      const [header, , signature] = token.split('.');
      const forged = `${header ?? ''}.${encode({ sub: USER_ID, ver: 0, admin: true })}.${signature ?? ''}`;

      await expect(service.verifyAccessToken(forged)).resolves.toBeUndefined();
    });

    it('rejects a token signed with another secret', async () => {
      const other = new TokenService(createJwtService('another-synthetic-secret-0000000002'));
      const token = await other.signAccessToken({ userId: USER_ID, tokenVersion: 0 });

      await expect(service.verifyAccessToken(token)).resolves.toBeUndefined();
    });

    it('rejects an unsigned "alg: none" token', async () => {
      const token = `${encode({ alg: 'none', typ: 'JWT' })}.${encode({ sub: USER_ID, ver: 0, exp: futureExpiry })}.`;

      await expect(service.verifyAccessToken(token)).resolves.toBeUndefined();
    });

    it('rejects a correctly signed token that uses another algorithm', async () => {
      const body = `${encode({ alg: 'HS512', typ: 'JWT' })}.${encode({ sub: USER_ID, ver: 0, exp: futureExpiry })}`;
      const signature = createHmac('sha512', SECRET).update(body).digest('base64url');

      await expect(service.verifyAccessToken(`${body}.${signature}`)).resolves.toBeUndefined();
    });

    it('rejects an expired token', async () => {
      const expired = signManually(
        { alg: 'HS256', typ: 'JWT' },
        { sub: USER_ID, ver: 0, exp: Math.floor(Date.now() / 1000) - 60 },
        SECRET,
      );

      await expect(service.verifyAccessToken(expired)).resolves.toBeUndefined();
    });

    it.each([
      ['missing subject', { ver: 0 }],
      ['subject that is not a UUID', { sub: 'admin', ver: 0 }],
      ['missing version', { sub: USER_ID }],
      ['text version', { sub: USER_ID, ver: '0' }],
      ['negative version', { sub: USER_ID, ver: -1 }],
      ['fractional version', { sub: USER_ID, ver: 1.5 }],
    ])('rejects a validly signed token with %s', async (_label, payload) => {
      const token = signManually(
        { alg: 'HS256', typ: 'JWT' },
        { ...payload, exp: futureExpiry },
        SECRET,
      );

      await expect(service.verifyAccessToken(token)).resolves.toBeUndefined();
    });
  });

  describe('refresh tokens', () => {
    it('generates a 256-bit random token and stores only its SHA-256 hash', () => {
      const secret = service.generateRefreshToken();

      expect(Buffer.from(secret.token, 'base64url')).toHaveLength(32);
      expect(secret.tokenHash).toMatch(/^[0-9a-f]{64}$/);
      expect(secret.tokenHash).toBe(service.hashRefreshToken(secret.token));
      expect(secret.tokenHash).not.toContain(secret.token);
    });

    it('never generates the same token twice', () => {
      expect(service.generateRefreshToken().token).not.toBe(service.generateRefreshToken().token);
    });
  });
});
