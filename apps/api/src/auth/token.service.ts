import { createHash, randomBytes } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';

const REFRESH_TOKEN_BYTES = 32;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface AccessTokenClaims {
  readonly userId: string;
  /** The user's token version when the token was issued. A mismatch means it was revoked. */
  readonly tokenVersion: number;
}

export interface RefreshTokenSecret {
  /** Sent to the client once and never stored. */
  readonly token: string;
  /** What the database keeps. */
  readonly tokenHash: string;
}

@Injectable()
export class TokenService {
  constructor(private readonly jwtService: JwtService) {}

  signAccessToken(claims: AccessTokenClaims): Promise<string> {
    return this.jwtService.signAsync({ ver: claims.tokenVersion }, { subject: claims.userId });
  }

  /**
   * Returns the claims of a valid access token, or undefined for anything else:
   * bad signature, wrong algorithm, expired, or an unexpected payload shape.
   */
  async verifyAccessToken(token: string | undefined): Promise<AccessTokenClaims | undefined> {
    if (token === undefined || token === '') {
      return undefined;
    }
    try {
      // Algorithm and secret are fixed in the module configuration, not taken from the token.
      const payload = await this.jwtService.verifyAsync<Record<string, unknown>>(token);
      const { sub, ver } = payload;
      if (typeof sub !== 'string' || !UUID_PATTERN.test(sub)) {
        return undefined;
      }
      if (typeof ver !== 'number' || !Number.isInteger(ver) || ver < 0) {
        return undefined;
      }
      return { userId: sub, tokenVersion: ver };
    } catch {
      return undefined;
    }
  }

  generateRefreshToken(): RefreshTokenSecret {
    const token = randomBytes(REFRESH_TOKEN_BYTES).toString('base64url');
    return { token, tokenHash: this.hashRefreshToken(token) };
  }

  /** SHA-256 is enough here: the input is 256 random bits, not a human-chosen secret. */
  hashRefreshToken(token: string): string {
    return createHash('sha256').update(token, 'utf8').digest('hex');
  }
}
