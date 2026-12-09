import { Injectable } from '@nestjs/common';
import { AuditService } from '../../audit/audit.service';
import { hashPassword } from '../../auth/password-hasher';
import { findPasswordPolicyViolation } from '../../auth/password-policy';
import { SessionService } from '../../auth/session.service';
import { badRequest, conflict } from '../../common/app-error';
import type { AuthContext, RequestOrigin } from '../../common/app-request';
import { PrismaService } from '../../database/prisma.service';
import { assertMayManage, loadUserOrFail, TEMPORARY_PASSWORD_TTL_MS } from '../user-rules';
import { UserRepository } from '../user.repository';
import type { UserRecord } from '../user.repository';

@Injectable()
export class ResetUserPasswordUseCase {
  constructor(
    private readonly prisma: PrismaService,
    private readonly users: UserRepository,
    private readonly sessions: SessionService,
    private readonly audit: AuditService,
  ) {}

  /**
   * Sets a temporary password for another user, ends their sessions and clears any lock.
   * The user must replace it at the next sign-in.
   */
  async execute(
    auth: AuthContext,
    userId: string,
    temporaryPassword: string,
    origin: RequestOrigin,
  ): Promise<UserRecord> {
    // Your own password changes only with proof of the current one.
    if (userId === auth.userId) {
      throw conflict('USE_CHANGE_PASSWORD', 'Use change password for your own account');
    }
    const target = await loadUserOrFail(this.users, this.prisma, userId);
    assertMayManage(auth, target);
    const violation = findPasswordPolicyViolation(temporaryPassword, target.email);
    if (violation !== undefined) {
      throw badRequest('WEAK_PASSWORD', violation);
    }

    // Hashing is deliberately slow, so it happens before the transaction opens.
    const passwordHash = await hashPassword(temporaryPassword);

    return this.prisma.$transaction(async (transaction) => {
      const updated = await this.users.setTemporaryPassword(
        transaction,
        target.id,
        passwordHash,
        new Date(Date.now() + TEMPORARY_PASSWORD_TTL_MS),
      );
      await this.sessions.revokeAllForUser(transaction, target.id);
      await this.audit.record(transaction, {
        actorId: auth.userId,
        action: 'user.credential_reset',
        entityType: 'user',
        entityId: target.id,
        outcome: 'SUCCESS',
        origin,
      });
      return updated;
    });
  }
}
