import { Injectable } from '@nestjs/common';
import { AuditService } from '../../audit/audit.service';
import { conflict, unauthenticated } from '../../common/app-error';
import type { AuthContext, RequestOrigin } from '../../common/app-request';
import { PrismaService } from '../../database/prisma.service';
import { UserRepository } from '../user.repository';
import type { UserRecord } from '../user.repository';

@Injectable()
export class UpdateProfileUseCase {
  constructor(
    private readonly prisma: PrismaService,
    private readonly users: UserRepository,
    private readonly audit: AuditService,
  ) {}

  /**
   * Updates the caller's own contact number. The target always comes from the session,
   * never from the request, so one user cannot edit another's profile.
   */
  async execute(
    auth: AuthContext,
    contactNumber: string | null,
    origin: RequestOrigin,
  ): Promise<UserRecord> {
    return this.prisma.$transaction(async (transaction) => {
      const user = await this.users.findById(auth.userId, transaction);
      if (user === null) {
        throw unauthenticated();
      }
      if (user.employee === null) {
        throw conflict('NO_EMPLOYEE_RECORD', 'Your account is not linked to an employee record');
      }

      await this.users.updateContactNumber(
        transaction,
        user.employee.id,
        contactNumber?.trim() ?? null,
      );
      await this.audit.record(transaction, {
        actorId: auth.userId,
        action: 'profile.update',
        entityType: 'employee',
        entityId: user.employee.id,
        outcome: 'SUCCESS',
        metadata: { changedFields: ['contactNumber'] },
        origin,
      });
      const updated = await this.users.findById(auth.userId, transaction);
      return updated ?? user;
    });
  }
}
