import { badRequest, conflict, forbidden, notFound } from '../common/app-error';
import type { AuthContext } from '../common/app-request';
import type { DatabaseClient } from '../database/prisma.service';
import { SUPER_ADMIN_ROLE_CODE } from '../roles/role-definitions';
import type { UserRecord, UserRepository } from './user.repository';

/** How long an administrator-set password can be used for the first login. */
export const TEMPORARY_PASSWORD_TTL_MS = 72 * 60 * 60 * 1000;

export function getRoleCodes(user: UserRecord): string[] {
  return user.userRoles.map(({ role }) => role.code);
}

export function isSuperAdmin(user: UserRecord): boolean {
  return getRoleCodes(user).includes(SUPER_ADMIN_ROLE_CODE);
}

export async function loadUserOrFail(
  users: UserRepository,
  database: DatabaseClient,
  userId: string,
): Promise<UserRecord> {
  const user = await users.findById(userId, database);
  if (user === null) {
    throw notFound('User not found');
  }
  return user;
}

/**
 * Object-level rule: a Super Admin account can be changed only by a Super Admin. Without it,
 * anyone granted user management could reset a Super Admin's password and take the account.
 */
export function assertMayManage(auth: AuthContext, target: UserRecord): void {
  if (isSuperAdmin(target) && !auth.roleCodes.includes(SUPER_ADMIN_ROLE_CODE)) {
    throw forbidden();
  }
}

/** Refuses an edit based on a copy of the user that someone else has since changed. */
export function assertNotStale(target: UserRecord, expectedUpdatedAt: string): void {
  if (target.updatedAt.getTime() !== new Date(expectedUpdatedAt).getTime()) {
    throw conflict('STALE_UPDATE', 'This user was changed by someone else. Reload and try again');
  }
}

/** Must run inside a serializable transaction, so two concurrent removals cannot both pass. */
export async function assertNotLastSuperAdmin(
  users: UserRepository,
  database: DatabaseClient,
  target: UserRecord,
): Promise<void> {
  if ((await users.countOtherActiveSuperAdmins(database, target.id)) === 0) {
    throw conflict(
      'LAST_SUPER_ADMIN',
      'The last active Super Admin cannot be deactivated or lose the role',
    );
  }
}

/** Turns role codes into role ids, refusing any code that does not exist. */
export async function resolveRoleIds(
  users: UserRepository,
  database: DatabaseClient,
  auth: AuthContext,
  roleCodes: readonly string[],
): Promise<string[]> {
  const roles = await users.findRolesByCodes(database, roleCodes);
  if (roles.length !== new Set(roleCodes).size) {
    throw badRequest('UNKNOWN_ROLE', 'One or more roles do not exist');
  }
  // Only a Super Admin can make another one.
  const grantsSuperAdmin = roleCodes.includes(SUPER_ADMIN_ROLE_CODE);
  if (grantsSuperAdmin && !auth.roleCodes.includes(SUPER_ADMIN_ROLE_CODE)) {
    throw forbidden();
  }
  return roles.map((role) => role.id);
}
