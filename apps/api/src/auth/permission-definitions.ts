/**
 * The permission catalogue. Code is the source of truth; the seed mirrors it into the database.
 * Endpoints are protected by these codes, never by role names.
 */
export const PERMISSION_DEFINITIONS = [
  {
    code: 'admin.users.manage',
    description: 'Create, update, activate and deactivate users, and reset their passwords',
  },
  {
    code: 'admin.roles.assign',
    description: 'Assign roles to users and remove them',
  },
  {
    code: 'users.read',
    description: 'View the user list and user details',
  },
  {
    code: 'roles.read',
    description: 'View roles and the permissions they grant',
  },
  {
    code: 'departments.read',
    description: 'View the list of departments',
  },
] as const;

export type PermissionCode = (typeof PERMISSION_DEFINITIONS)[number]['code'];
