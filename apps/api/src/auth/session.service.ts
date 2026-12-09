import { randomUUID } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import type { RequestOrigin } from '../common/app-request';
import { APP_CONFIG } from '../config/app-config';
import type { AppConfig } from '../config/app-config';
import type { DatabaseClient } from '../database/prisma.service';
import type { SessionTokens } from './auth-cookies';
import { TokenService } from './token.service';

export interface IssuedSession extends SessionTokens {
  readonly refreshTokenId: string;
}

export interface SessionSubject {
  readonly userId: string;
  readonly tokenVersion: number;
}

@Injectable()
export class SessionService {
  constructor(
    private readonly tokens: TokenService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  /**
   * Creates an access token and a stored refresh token. A new login starts a new token
   * family; a rotation passes the family of the token it replaces.
   */
  async issue(
    database: DatabaseClient,
    subject: SessionSubject,
    origin: RequestOrigin,
    familyId: string = randomUUID(),
  ): Promise<IssuedSession> {
    const refresh = this.tokens.generateRefreshToken();
    const stored = await database.refreshToken.create({
      data: {
        userId: subject.userId,
        tokenHash: refresh.tokenHash,
        familyId,
        expiresAt: new Date(Date.now() + this.config.refreshTokenTtlSeconds * 1000),
        userAgent: origin.userAgent ?? null,
        ipAddress: origin.ipAddress ?? null,
      },
      select: { id: true },
    });
    const accessToken = await this.tokens.signAccessToken(subject);
    return { accessToken, refreshToken: refresh.token, refreshTokenId: stored.id };
  }

  /** Ends every session of a user: used on password change, deactivation and role change. */
  async revokeAllForUser(database: DatabaseClient, userId: string): Promise<void> {
    await database.refreshToken.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }
}
