import { Injectable } from '@nestjs/common';
import { AuditService } from '../../audit/audit.service';
import { hashPassword } from '../../auth/password-hasher';
import { findPasswordPolicyViolation } from '../../auth/password-policy';
import { badRequest, conflict, forbidden } from '../../common/app-error';
import type { AuthContext, RequestOrigin } from '../../common/app-request';
import { PrismaService } from '../../database/prisma.service';
import { resolveRoleIds, TEMPORARY_PASSWORD_TTL_MS } from '../user-rules';
import { UserRepository } from '../user.repository';
import type { UserRecord } from '../user.repository';

export interface CreateUserInput {
  readonly email: string;
  readonly temporaryPassword: string;
  readonly roleCodes: readonly string[];
}

@Injectable()
export class CreateUserUseCase {
  constructor(
    private readonly prisma: PrismaService,
    private readonly users: UserRepository,
    private readonly audit: AuditService,
  ) {}

  async execute(
    auth: AuthContext,
    input: CreateUserInput,
    origin: RequestOrigin,
  ): Promise<UserRecord> {
    // Creating a user hands out roles, so it needs the role permission as well.
    if (!auth.permissions.has('admin.roles.assign')) {
      throw forbidden();
    }
    const email = input.email.trim().toLowerCase();
    const violation = findPasswordPolicyViolation(input.temporaryPassword, email);
    if (violation !== undefined) {
      throw badRequest('WEAK_PASSWORD', violation);
    }
    if (await this.users.isEmailTaken(email)) {
      throw conflict('EMAIL_TAKEN', 'A user with this email already exists');
    }

    // Hashing is deliberately slow, so it happens before the transaction opens.
    const passwordHash = await hashPassword(input.temporaryPassword);

    return this.prisma.$transaction(async (transaction) => {
      const roleIds = await resolveRoleIds(this.users, transaction, auth, input.roleCodes);
      const created = await this.users.create(transaction, {
        email,
        passwordHash,
        temporaryPasswordExpiresAt: new Date(Date.now() + TEMPORARY_PASSWORD_TTL_MS),
        roleIds,
        assignedById: auth.userId,
      });
      await this.audit.record(transaction, {
        actorId: auth.userId,
        action: 'user.create',
        entityType: 'user',
        entityId: created.id,
        outcome: 'SUCCESS',
        metadata: { roleCodes: [...input.roleCodes].sort() },
        origin,
      });
      return created;
    });
  }
}
