import { randomBytes } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { AuditService } from '../../audit/audit.service';
import { unauthenticated } from '../../common/app-error';
import type { AppError } from '../../common/app-error';
import type { RequestOrigin } from '../../common/app-request';
import { PrismaService } from '../../database/prisma.service';
import { AuthUserRepository } from '../auth-user.repository';
import type { LoginCandidate } from '../auth-user.repository';
import { hashPassword, verifyPassword } from '../password-hasher';
import { SessionService } from '../session.service';
import type { IssuedSession } from '../session.service';

export const MAX_FAILED_LOGINS = 5;
export const LOCK_DURATION_MS = 15 * 60 * 1000;

export interface LoginInput {
  readonly email: string;
  readonly password: string;
}

export interface LoginResult {
  readonly userId: string;
  readonly session: IssuedSession;
}

type FailureReason =
  'unknown_user' | 'locked' | 'wrong_password' | 'inactive' | 'temporary_password_expired';

@Injectable()
export class LoginUseCase {
  private dummyHash: Promise<string> | undefined;

  constructor(
    private readonly prisma: PrismaService,
    private readonly users: AuthUserRepository,
    private readonly sessions: SessionService,
    private readonly audit: AuditService,
  ) {}

  async execute(input: LoginInput, origin: RequestOrigin): Promise<LoginResult> {
    const email = input.email.trim().toLowerCase();
    const user = await this.users.findLoginCandidateByEmail(email);

    if (user === null) {
      // Spend the same time as a real check, so response time does not reveal who exists.
      await verifyPassword(input.password, await this.getDummyHash());
      throw await this.fail(undefined, 'unknown_user', origin);
    }

    // Always verified, even for a locked account, for the same timing reason.
    const isPasswordCorrect = await verifyPassword(input.password, user.passwordHash);
    const now = Date.now();

    if (user.lockedUntil !== null && user.lockedUntil.getTime() > now) {
      throw await this.fail(user, 'locked', origin);
    }
    if (!isPasswordCorrect) {
      await this.countFailure(user, now, origin);
      throw await this.fail(user, 'wrong_password', origin);
    }
    if (!user.isActive) {
      throw await this.fail(user, 'inactive', origin);
    }
    if (
      user.mustChangePassword &&
      user.temporaryPasswordExpiresAt !== null &&
      user.temporaryPasswordExpiresAt.getTime() <= now
    ) {
      throw await this.fail(user, 'temporary_password_expired', origin);
    }

    const session = await this.prisma.$transaction(async (transaction) => {
      await transaction.user.update({
        where: { id: user.id },
        // Sign-in bookkeeping keeps updatedAt, which marks edits to the account itself:
        // otherwise every login would make an administrator's open copy stale.
        data: {
          failedLoginCount: 0,
          lockedUntil: null,
          lastLoginAt: new Date(now),
          updatedAt: user.updatedAt,
        },
      });
      const issued = await this.sessions.issue(
        transaction,
        { userId: user.id, tokenVersion: user.tokenVersion },
        origin,
      );
      await this.audit.record(transaction, {
        actorId: user.id,
        action: 'auth.login',
        entityType: 'user',
        entityId: user.id,
        outcome: 'SUCCESS',
        origin,
      });
      return issued;
    });
    return { userId: user.id, session };
  }

  private getDummyHash(): Promise<string> {
    this.dummyHash ??= hashPassword(randomBytes(24).toString('base64url'));
    return this.dummyHash;
  }

  private async countFailure(
    user: LoginCandidate,
    now: number,
    origin: RequestOrigin,
  ): Promise<void> {
    const updated = await this.prisma.user.update({
      where: { id: user.id },
      data: { failedLoginCount: { increment: 1 }, updatedAt: user.updatedAt },
      select: { failedLoginCount: true },
    });
    if (updated.failedLoginCount < MAX_FAILED_LOGINS) {
      return;
    }
    await this.prisma.$transaction(async (transaction) => {
      await transaction.user.update({
        where: { id: user.id },
        data: {
          failedLoginCount: 0,
          lockedUntil: new Date(now + LOCK_DURATION_MS),
          updatedAt: user.updatedAt,
        },
      });
      await this.audit.record(transaction, {
        actorId: user.id,
        action: 'auth.lockout',
        entityType: 'user',
        entityId: user.id,
        outcome: 'SUCCESS',
        metadata: { failedAttempts: MAX_FAILED_LOGINS },
        origin,
      });
    });
  }

  /**
   * Records why the login failed and returns the one error every failure shares, so the
   * client cannot tell an unknown email from a wrong password, a lock or a deactivation.
   * The attempted email is not recorded: people sometimes type a password into that field.
   */
  private async fail(
    user: LoginCandidate | undefined,
    reason: FailureReason,
    origin: RequestOrigin,
  ): Promise<AppError> {
    await this.audit.record(this.prisma, {
      actorId: user?.id,
      action: 'auth.login',
      entityType: 'user',
      entityId: user?.id,
      outcome: 'FAILURE',
      metadata: { reason },
      origin,
    });
    return unauthenticated('INVALID_CREDENTIALS', 'Email or password is incorrect');
  }
}
