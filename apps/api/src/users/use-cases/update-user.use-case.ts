import { Injectable } from '@nestjs/common';
import { AuditService } from '../../audit/audit.service';
import { conflict } from '../../common/app-error';
import type { AuthContext, RequestOrigin } from '../../common/app-request';
import { PrismaService } from '../../database/prisma.service';
import { assertMayManage, assertNotStale, loadUserOrFail } from '../user-rules';
import { UserRepository } from '../user.repository';
import type { UserRecord } from '../user.repository';

export interface UpdateUserInput {
  readonly email: string;
  readonly expectedUpdatedAt: string;
}

@Injectable()
export class UpdateUserUseCase {
  constructor(
    private readonly prisma: PrismaService,
    private readonly users: UserRepository,
    private readonly audit: AuditService,
  ) {}

  async execute(
    auth: AuthContext,
    userId: string,
    input: UpdateUserInput,
    origin: RequestOrigin,
  ): Promise<UserRecord> {
    const email = input.email.trim().toLowerCase();

    return this.prisma.$transaction(async (transaction) => {
      const target = await loadUserOrFail(this.users, transaction, userId);
      assertMayManage(auth, target);
      assertNotStale(target, input.expectedUpdatedAt);
      if (await this.users.isEmailTaken(email, target.id)) {
        throw conflict('EMAIL_TAKEN', 'A user with this email already exists');
      }

      const updated = await this.users.updateEmail(transaction, target.id, email, target.updatedAt);
      if (updated === null) {
        throw conflict(
          'STALE_UPDATE',
          'This user was changed by someone else. Reload and try again',
        );
      }
      await this.audit.record(transaction, {
        actorId: auth.userId,
        action: 'user.update',
        entityType: 'user',
        entityId: target.id,
        outcome: 'SUCCESS',
        metadata: { changedFields: ['email'] },
        origin,
      });
      return updated;
    });
  }
}
