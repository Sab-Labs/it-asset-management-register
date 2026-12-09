import { Injectable } from '@nestjs/common';
import { AuditService } from '../../audit/audit.service';
import { SessionService } from '../../auth/session.service';
import { conflict } from '../../common/app-error';
import type { AuthContext, RequestOrigin } from '../../common/app-request';
import { PrismaService } from '../../database/prisma.service';
import { SUPER_ADMIN_ROLE_CODE } from '../../roles/role-definitions';
import {
  assertMayManage,
  assertNotLastSuperAdmin,
  assertNotStale,
  getRoleCodes,
  loadUserOrFail,
  resolveRoleIds,
} from '../user-rules';
import { UserRepository } from '../user.repository';
import type { UserRecord } from '../user.repository';

export interface SetUserRolesInput {
  readonly roleCodes: readonly string[];
  readonly expectedUpdatedAt: string;
}

@Injectable()
export class SetUserRolesUseCase {
  constructor(
    private readonly prisma: PrismaService,
    private readonly users: UserRepository,
    private readonly sessions: SessionService,
    private readonly audit: AuditService,
  ) {}

  async execute(
    auth: AuthContext,
    userId: string,
    input: SetUserRolesInput,
    origin: RequestOrigin,
  ): Promise<UserRecord> {
    // Nobody changes their own privileges, in either direction.
    if (userId === auth.userId) {
      throw conflict('CANNOT_CHANGE_OWN_ROLES', 'You cannot change your own roles');
    }

    return this.prisma.$transaction(
      async (transaction) => {
        const target = await loadUserOrFail(this.users, transaction, userId);
        assertMayManage(auth, target);
        assertNotStale(target, input.expectedUpdatedAt);
        const roleIds = await resolveRoleIds(this.users, transaction, auth, input.roleCodes);

        const before = getRoleCodes(target);
        const added = input.roleCodes.filter((code) => !before.includes(code)).sort();
        const removed = before.filter((code) => !input.roleCodes.includes(code)).sort();
        if (added.length === 0 && removed.length === 0) {
          return target;
        }
        if (target.isActive && removed.includes(SUPER_ADMIN_ROLE_CODE)) {
          await assertNotLastSuperAdmin(this.users, transaction, target);
        }

        const updated = await this.users.replaceRoles(transaction, target.id, roleIds, auth.userId);
        // The user signs in again, so no session outlives the privileges it was issued under.
        await this.sessions.revokeAllForUser(transaction, target.id);
        await this.audit.record(transaction, {
          actorId: auth.userId,
          action: 'user.roles_change',
          entityType: 'user',
          entityId: target.id,
          outcome: 'SUCCESS',
          metadata: { added, removed },
          origin,
        });
        return updated;
      },
      { isolationLevel: 'Serializable' },
    );
  }
}
