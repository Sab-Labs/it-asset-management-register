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
  {
    code: 'admin.departments.manage',
    description: 'Create, update, activate and deactivate departments',
  },
  {
    code: 'locations.read',
    description: 'View the list of office locations',
  },
  {
    code: 'admin.locations.manage',
    description: 'Create, update, activate and deactivate office locations',
  },
  {
    code: 'categories.read',
    description: 'View asset categories and their custom fields',
  },
  {
    code: 'admin.categories.manage',
    description: 'Create, update, activate and deactivate asset categories',
  },
  {
    code: 'employees.read',
    description: 'View every employee record',
  },
  {
    code: 'employees.read.department',
    description: 'View employee records in your own department only',
  },
  {
    code: 'admin.employees.manage',
    description: 'Create, update, activate and deactivate employee records',
  },
  {
    code: 'settings.read',
    description: 'View the organization settings',
  },
  {
    code: 'admin.settings.manage',
    description: 'Change the organization settings',
  },
  {
    code: 'admin.audit.read',
    description: 'Read the audit log',
  },
  {
    code: 'assets.read',
    description: 'View every asset in the register',
  },
  {
    code: 'assets.read.department',
    description: 'View the assets of your own department only',
  },
  {
    code: 'assets.manage',
    description: 'Register assets, edit them and mark them lost or found',
  },
  {
    code: 'assets.export',
    description: 'Export the asset register as a CSV file',
  },
  {
    code: 'assets.retire',
    description: 'Retire assets and record their disposal',
  },
  {
    code: 'depreciation.read',
    description: 'View depreciation and book values',
  },
  {
    code: 'depreciation.manage',
    description: 'Set useful life and residual value',
  },
  {
    code: 'assets.read.own',
    description: 'View the assets you currently hold',
  },
  {
    code: 'assignments.read',
    description: 'View every asset assignment',
  },
  {
    code: 'assignments.read.department',
    description: "View the assignments of your own department's employees",
  },
  {
    code: 'assignments.manage',
    description: 'Allocate assets and cancel pending allocations',
  },
  {
    code: 'assignments.approve',
    description: "Approve or reject allocations to your department's employees",
  },
  {
    code: 'assignments.acknowledge',
    description: 'Acknowledge allocations made to you',
  },
  {
    code: 'returns.manage',
    description: 'Process asset returns and inspect returned assets',
  },
  {
    code: 'returns.acknowledge',
    description: 'Acknowledge the return of an asset you held',
  },
  {
    code: 'transfers.read',
    description: 'View all asset transfers',
  },
  {
    code: 'transfers.read.department',
    description: 'View transfers into or out of your department',
  },
  {
    code: 'transfers.manage',
    description: 'Request and cancel asset transfers',
  },
  {
    code: 'transfers.approve',
    description: 'Approve or reject transfers into your department',
  },
  {
    code: 'warranty.manage',
    description: 'Record asset warranty and AMC contracts',
  },
  {
    code: 'licenses.read',
    description: 'View software licences and who holds their seats',
  },
  {
    code: 'licenses.manage',
    description: 'Add, edit, close and reopen software licences; assign and release seats',
  },
  {
    code: 'maintenance.request',
    description: 'Raise maintenance requests for assets you hold',
  },
  {
    code: 'maintenance.read',
    description: 'View every maintenance request',
  },
  {
    code: 'maintenance.read.department',
    description: "View maintenance requests for your department's assets",
  },
  {
    code: 'maintenance.manage',
    description: 'Assign, update and cancel any maintenance request',
  },
  {
    code: 'maintenance.work',
    description: 'Raise requests for any asset and work on maintenance requests assigned to you',
  },
  {
    code: 'notifications.read',
    description: 'View and mark your own notifications',
  },
  {
    code: 'reports.read',
    description: 'Run and export every report across the organization',
  },
  {
    code: 'reports.read.department',
    description: "Run and export every report for your department's assets",
  },
  {
    code: 'reports.maintenance',
    description: 'Run and export the maintenance history report',
  },
] as const;

export type PermissionCode = (typeof PERMISSION_DEFINITIONS)[number]['code'];
