import { Injectable } from '@nestjs/common';
import { AuditService } from '../../audit/audit.service';
import type { RequestOrigin } from '../../common/app-request';
import { PrismaService } from '../../database/prisma.service';
import { TokenService } from '../token.service';

@Injectable()
export class LogoutUseCase {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tokens: TokenService,
    private readonly audit: AuditService,
  ) {}

  /**
   * Revokes the presented refresh token. Works without a valid access token, so a user
   * whose access token has already expired can still sign out. Unknown tokens are ignored.
   */
  async execute(refreshToken: string | undefined, origin: RequestOrigin): Promise<void> {
    if (refreshToken === undefined) {
      return;
    }
    const tokenHash = this.tokens.hashRefreshToken(refreshToken);
    await this.prisma.$transaction(async (transaction) => {
      const stored = await transaction.refreshToken.findUnique({
        where: { tokenHash },
        select: { id: true, userId: true, revokedAt: true },
      });
      if (stored === null || stored.revokedAt !== null) {
        return;
      }
      await transaction.refreshToken.update({
        where: { id: stored.id },
        data: { revokedAt: new Date() },
      });
      await this.audit.record(transaction, {
        actorId: stored.userId,
        action: 'auth.logout',
        entityType: 'user',
        entityId: stored.userId,
        outcome: 'SUCCESS',
        origin,
      });
    });
  }
}
