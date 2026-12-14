import type { DatabaseClient } from '../database/prisma.service';

export interface ApproverQuery {
  /** The department whose manager must decide. */
  readonly departmentId: string;
  /** The permission the approval endpoint requires. */
  readonly permission: 'assignments.approve' | 'transfers.approve';
  /** The person receiving the asset, who may not approve their own (SOD-2). */
  readonly recipientEmployeeId: string;
}

/**
 * Whether anyone could approve: an active user who holds the permission through a role, whose
 * employee record is in the department and is not the recipient. These are the same conditions
 * the approve endpoint checks, so a request is never created that nobody can decide (CC-01).
 */
export async function hasEligibleApprover(
  database: DatabaseClient,
  query: ApproverQuery,
): Promise<boolean> {
  const count = await database.user.count({
    where: {
      isActive: true,
      employee: { departmentId: query.departmentId, id: { not: query.recipientEmployeeId } },
      userRoles: {
        some: { role: { rolePermissions: { some: { permission: { code: query.permission } } } } },
      },
    },
  });
  return count > 0;
}
