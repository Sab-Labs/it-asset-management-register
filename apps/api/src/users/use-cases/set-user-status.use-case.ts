import { Injectable } from '@nestjs/common';
import { AuditService } from '../../audit/audit.service';
import { SessionService } from '../../auth/session.service';
import { conflict } from '../../common/app-error';
import type { AuthContext, RequestOrigin } from '../../common/app-request';
import { PrismaService } from '../../database/prisma.service';
import {
  assertMayManage,
  assertNotLastSuperAdmin,
  assertNotStale,
  isSuperAdmin,
  loadUserOrFail,
} from '../user-rules';
import { UserRepository } from '../user.repository';
import type { UserRecord } from '../user.repository';

export interface SetUserStatusInput {
  readonly isActive: boolean;
  readonly expectedUpdatedAt: string;
}

@Injectable()
export class SetUserStatusUseCase {
  constructor(
    private readonly prisma: PrismaService,
    private readonly users: UserRepository,
    private readonly sessions: SessionService,
    private readonly audit: AuditService,
  ) {}

  async execute(
    auth: AuthContext,
    userId: string,
    input: SetUserStatusInput,
    origin: RequestOrigin,
  ): Promise<UserRecord> {
    if (userId === auth.userId) {
      throw conflict('CANNOT_CHANGE_OWN_STATUS', 'You cannot activate or deactivate yourself');
    }

    // Serializable: two admins deactivating the last two Super Admins cannot both succeed.
    return this.prisma.$transaction(
      async (transaction) => {
        const target = await loadUserOrFail(this.users, transaction, userId);
        assertMayManage(auth, target);
        assertNotStale(target, input.expectedUpdatedAt);
        if (target.isActive === input.isActive) {
          return target;
        }
        if (!input.isActive && isSuperAdmin(target)) {
          await assertNotLastSuperAdmin(this.users, transaction, target);
        }

        const updated = await this.users.setActive(transaction, target.id, input.isActive);
        if (!input.isActive) {
          await this.sessions.revokeAllForUser(transaction, target.id);
        }
        await this.audit.record(transaction, {
          actorId: auth.userId,
          action: input.isActive ? 'user.activate' : 'user.deactivate',
          entityType: 'user',
          entityId: target.id,
          outcome: 'SUCCESS',
          origin,
        });
        return updated;
      },
      { isolationLevel: 'Serializable' },
    );
  }
}
