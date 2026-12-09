import { Injectable } from '@nestjs/common';
import { AuditService } from '../../audit/audit.service';
import { badRequest, unauthenticated } from '../../common/app-error';
import type { AuthContext, RequestOrigin } from '../../common/app-request';
import { PrismaService } from '../../database/prisma.service';
import { AuthUserRepository } from '../auth-user.repository';
import { hashPassword, verifyPassword } from '../password-hasher';
import { findPasswordPolicyViolation } from '../password-policy';
import { SessionService } from '../session.service';
import type { IssuedSession } from '../session.service';

export interface ChangePasswordInput {
  readonly currentPassword: string;
  readonly newPassword: string;
}

@Injectable()
export class ChangePasswordUseCase {
  constructor(
    private readonly prisma: PrismaService,
    private readonly users: AuthUserRepository,
    private readonly sessions: SessionService,
    private readonly audit: AuditService,
  ) {}

  /**
   * Changes the caller's own password, ends all their other sessions and returns a fresh
   * session for this device.
   */
  async execute(
    auth: AuthContext,
    input: ChangePasswordInput,
    origin: RequestOrigin,
  ): Promise<IssuedSession> {
    const user = await this.users.findLoginCandidateById(auth.userId);
    if (user === null) {
      throw unauthenticated();
    }
    if (!(await verifyPassword(input.currentPassword, user.passwordHash))) {
      await this.audit.record(this.prisma, {
        actorId: user.id,
        action: 'auth.password_change',
        entityType: 'user',
        entityId: user.id,
        outcome: 'FAILURE',
        metadata: { reason: 'wrong_current_credential' },
        origin,
      });
      throw badRequest('INVALID_CURRENT_PASSWORD', 'Current password is incorrect');
    }
    const violation = findPasswordPolicyViolation(input.newPassword, user.email);
    if (violation !== undefined) {
      throw badRequest('WEAK_PASSWORD', violation);
    }
    if (await verifyPassword(input.newPassword, user.passwordHash)) {
      throw badRequest('PASSWORD_UNCHANGED', 'New password must differ from the current one');
    }

    // Hashing is deliberately slow, so it happens before the transaction opens.
    const passwordHash = await hashPassword(input.newPassword);

    return this.prisma.$transaction(async (transaction) => {
      const updated = await transaction.user.update({
        where: { id: user.id },
        data: {
          passwordHash,
          passwordChangedAt: new Date(),
          mustChangePassword: false,
          temporaryPasswordExpiresAt: null,
          // Invalidates every access token issued before this moment.
          tokenVersion: { increment: 1 },
        },
        select: { tokenVersion: true },
      });
      await this.sessions.revokeAllForUser(transaction, user.id);
      await this.audit.record(transaction, {
        actorId: user.id,
        action: 'auth.password_change',
        entityType: 'user',
        entityId: user.id,
        outcome: 'SUCCESS',
        origin,
      });
      return this.sessions.issue(
        transaction,
        { userId: user.id, tokenVersion: updated.tokenVersion },
        origin,
      );
    });
  }
}
