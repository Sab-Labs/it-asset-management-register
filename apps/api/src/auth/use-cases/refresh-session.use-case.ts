import { Injectable } from '@nestjs/common';
import { AuditService } from '../../audit/audit.service';
import { unauthenticated } from '../../common/app-error';
import type { AppError } from '../../common/app-error';
import type { RequestOrigin } from '../../common/app-request';
import { PrismaService } from '../../database/prisma.service';
import { SessionService } from '../session.service';
import type { IssuedSession } from '../session.service';
import { TokenService } from '../token.service';

/**
 * Two browser tabs can send the same refresh token at nearly the same moment. Within this
 * window the second one is simply refused, without treating it as theft; its retry succeeds
 * with the cookie the first tab's response already set.
 */
export const ROTATION_GRACE_MS = 10_000;

function sessionExpired(): AppError {
  return unauthenticated('SESSION_EXPIRED', 'Your session has expired. Sign in again');
}

@Injectable()
export class RefreshSessionUseCase {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tokens: TokenService,
    private readonly sessions: SessionService,
    private readonly audit: AuditService,
  ) {}

  async execute(refreshToken: string | undefined, origin: RequestOrigin): Promise<IssuedSession> {
    if (refreshToken === undefined) {
      throw sessionExpired();
    }
    const stored = await this.prisma.refreshToken.findUnique({
      where: { tokenHash: this.tokens.hashRefreshToken(refreshToken) },
      select: {
        id: true,
        userId: true,
        familyId: true,
        expiresAt: true,
        revokedAt: true,
        replacedById: true,
        user: { select: { isActive: true, tokenVersion: true } },
      },
    });
    if (stored === null) {
      throw sessionExpired();
    }

    const now = Date.now();
    if (stored.revokedAt !== null) {
      // Only a rotated token coming back signals a copy. One ended by logout or a password
      // change has no successor and is simply expired.
      const wasRotated = stored.replacedById !== null;
      const isWithinGrace = now - stored.revokedAt.getTime() <= ROTATION_GRACE_MS;
      if (wasRotated && !isWithinGrace) {
        await this.revokeFamilyAfterReuse(stored.userId, stored.familyId, origin);
      }
      throw sessionExpired();
    }
    if (stored.expiresAt.getTime() <= now || !stored.user.isActive) {
      throw sessionExpired();
    }

    return this.prisma.$transaction(async (transaction) => {
      const issued = await this.sessions.issue(
        transaction,
        { userId: stored.userId, tokenVersion: stored.user.tokenVersion },
        origin,
        stored.familyId,
      );
      // Conditional on still being unrevoked: of two concurrent rotations only one wins.
      const rotated = await transaction.refreshToken.updateMany({
        where: { id: stored.id, revokedAt: null },
        data: { revokedAt: new Date(now), replacedById: issued.refreshTokenId },
      });
      if (rotated.count !== 1) {
        throw sessionExpired();
      }
      return issued;
    });
  }

  /** A rotated token presented again means it was copied: end every session descended from it. */
  private async revokeFamilyAfterReuse(
    userId: string,
    familyId: string,
    origin: RequestOrigin,
  ): Promise<void> {
    await this.prisma.$transaction(async (transaction) => {
      await transaction.refreshToken.updateMany({
        where: { familyId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      await this.audit.record(transaction, {
        actorId: userId,
        action: 'auth.refresh_reuse_detected',
        entityType: 'user',
        entityId: userId,
        outcome: 'FAILURE',
        metadata: { familyId },
        origin,
      });
    });
  }
}
