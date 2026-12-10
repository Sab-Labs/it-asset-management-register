// Week 1 scenarios (docs/test-plan.md section 7): sign-in, roles, master data, pages, deactivation.
import { Client, employeeBody, strongPassword } from './lib.mjs';

const NAV = [
  ['/users', ['users.read']],
  ['/employees', ['employees.read', 'employees.read.department']],
  ['/departments', ['departments.read']],
  ['/locations', ['locations.read']],
  ['/asset-categories', ['categories.read']],
];

const LIST = [
  ['/users', ['users.read']],
  ['/roles', ['roles.read']],
  ['/departments', ['departments.read']],
  ['/locations', ['locations.read']],
  ['/asset-categories', ['categories.read']],
  ['/employees', ['employees.read', 'employees.read.department']],
];

const grants = (permissions, anyOf) => anyOf.some((code) => permissions.has(code));

/**
 * Runs the Week 1 checks and returns what later scenarios build on: the signed-in admin,
 * one signed-in client per role, and the master data created here.
 */
export async function runWeek1({ results, adminEmail, adminInitialPassword }) {
  const check = results.check.bind(results);

  results.start('Signed out');
  const anon = new Client();
  check('anonymous API call is refused with 401', (await anon.api('GET', '/users')).status === 401);
  const anonPage = await anon.page('/users');
  // By design (test-plan.md section 8, note 2): the page answers 200 and the browser tries a
  // silent refresh, because the refresh cookie is not sent to page routes; then it goes to sign-in.
  check(
    'signed-out page visit leads to sign-in',
    ([302, 303, 307, 308].includes(anonPage.status) && /\/login/.test(anonPage.location ?? '')) ||
      (anonPage.status === 200 && anonPage.html.includes('Restoring your session')),
    String(anonPage.status),
  );
  const loginPage = await anon.page('/login');
  check('sign-in page renders', loginPage.status === 200 && /Sign in/i.test(loginPage.html));
  const foreign = await fetch(`${anon.base}/api/v1/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: 'http://evil.example' },
    body: JSON.stringify({ email: adminEmail, password: adminInitialPassword }),
  });
  check(
    'state change from a foreign origin is refused',
    foreign.status === 403,
    String(foreign.status),
  );

  results.start('Forced password change');
  const admin = new Client();
  const bad = await admin.signIn(adminEmail, 'Wrong-password-123!');
  check(
    'wrong password gives INVALID_CREDENTIALS',
    bad.status === 401 && bad.json?.code === 'INVALID_CREDENTIALS',
  );
  const first = await admin.signIn(adminEmail, adminInitialPassword);
  check('seeded admin signs in', first.status === 200, String(first.status));
  check('seeded admin must change password', first.json?.mustChangePassword === true);
  const pending = await admin.api('GET', '/users');
  check(
    'pending password change blocks other endpoints',
    pending.status === 403,
    String(pending.status),
  );
  const pendingPage = await admin.page('/users');
  check(
    'pending password change sends pages to /change-password',
    /change-password/.test(pendingPage.location ?? '') || /Change password/i.test(pendingPage.html),
    String(pendingPage.status),
  );
  const weak = await admin.api('POST', '/auth/change-password', {
    currentPassword: adminInitialPassword,
    newPassword: 'password1234',
  });
  check('weak new password is refused', weak.status === 400 && weak.json?.code === 'WEAK_PASSWORD');
  const changed = await admin.api('POST', '/auth/change-password', {
    currentPassword: adminInitialPassword,
    newPassword: strongPassword(),
  });
  check('admin changes password', changed.status === 204, String(changed.status));
  const me = await admin.api('GET', '/auth/me');
  check(
    'password change clears the flag',
    me.status === 200 && me.json?.mustChangePassword === false,
  );
  check(
    'old password no longer works',
    (await new Client().signIn(adminEmail, adminInitialPassword)).status === 401,
  );

  results.start('One user per role');
  const roleCodes = ((await admin.api('GET', '/roles')).json ?? []).map((role) => role.code);
  check('roles are listed', roleCodes.length === 5, roleCodes.join(','));
  const roleClients = {};
  for (const code of roleCodes.filter((roleCode) => roleCode !== 'super_admin')) {
    const email = `e2e-${code.replaceAll('_', '-')}@example.test`;
    const temporary = strongPassword();
    const created = await admin.api('POST', '/users', {
      email,
      temporaryPassword: temporary,
      roleCodes: [code],
    });
    check(`admin creates ${code} user`, created.status === 201, String(created.status));
    const client = new Client();
    await client.signIn(email, temporary);
    const change = await client.api('POST', '/auth/change-password', {
      currentPassword: temporary,
      newPassword: strongPassword(),
    });
    check(`${code} completes first-sign-in password change`, change.status === 204);
    const permissions = new Set((await client.api('GET', '/auth/me')).json?.permissions ?? []);
    roleClients[code] = { client, permissions, userId: created.json?.id, email };

    const dashboard = await client.page('/');
    check(`${code} dashboard renders`, dashboard.status === 200, String(dashboard.status));
    for (const [href, anyOf] of NAV) {
      const expected = grants(permissions, anyOf);
      check(
        `${code} nav ${href} ${expected ? 'shown' : 'hidden'}`,
        dashboard.html.includes(`href="${href}"`) === expected,
      );
    }
    for (const [path, anyOf] of LIST) {
      const expected = grants(permissions, anyOf) ? 200 : 403;
      const got = (await client.api('GET', path)).status;
      check(`${code} GET ${path} -> ${expected}`, got === expected, String(got));
    }
    if (!permissions.has('users.read')) {
      const denied = await client.page('/users');
      check(
        `${code} /users page shows access denied`,
        denied.status === 200 && denied.html.includes('You do not have access to this page'),
        String(denied.status),
      );
    }
    if (!permissions.has('admin.users.manage')) {
      const escalate = await client.api('POST', '/users', {
        email: `e2e-escalate-${code}@example.test`,
        temporaryPassword: strongPassword(),
        roleCodes: ['super_admin'],
      });
      check(`${code} cannot create users`, escalate.status === 403, String(escalate.status));
    }
    if (!permissions.has('admin.departments.manage')) {
      const write = await client.api('POST', '/departments', {
        code: `X${code.length}`,
        name: `No ${code}`,
        description: null,
        managerEmployeeId: null,
      });
      check(`${code} cannot create departments`, write.status === 403, String(write.status));
    }
  }

  results.start('Master data');
  const location = await admin.api('POST', '/locations', {
    code: 'e2e-hq',
    name: 'E2E Head Office',
    address: '1 Test Street',
  });
  check(
    'create location (code upper-cased)',
    location.status === 201 && location.json?.code === 'E2E-HQ',
  );
  const duplicate = await admin.api('POST', '/locations', {
    code: 'E2E-HQ',
    name: 'Another',
    address: null,
  });
  check(
    'duplicate location code refused',
    duplicate.status === 409 && duplicate.json?.code === 'CODE_TAKEN',
  );
  const department = await admin.api('POST', '/departments', {
    code: 'E2EFIN',
    name: 'E2E Finance',
    description: 'Synthetic',
    managerEmployeeId: null,
  });
  check('create department', department.status === 201, String(department.status));
  const category = await admin.api('POST', '/asset-categories', {
    code: 'E2ELAP',
    name: 'E2E Laptop',
    description: null,
    customFieldDefinitions: [{ key: 'ramGb', label: 'RAM (GB)', type: 'number', required: true }],
  });
  check(
    'create category with a custom field',
    category.status === 201 && category.json?.customFieldDefinitions?.length === 1,
  );
  const duplicateKey = await admin.api('POST', '/asset-categories', {
    code: 'E2EDUP',
    name: 'E2E Dup',
    description: null,
    customFieldDefinitions: [
      { key: 'a', label: 'A', type: 'text', required: false },
      { key: 'a', label: 'B', type: 'text', required: false },
    ],
  });
  check(
    'duplicate custom field key refused',
    duplicateKey.status === 400,
    String(duplicateKey.status),
  );

  const manager = await admin.api(
    'POST',
    '/employees',
    employeeBody({
      employeeCode: 'E2E-M1',
      fullName: 'Test Manager',
      email: 'e2e-manager.employee@example.test',
      departmentId: department.json?.id,
      locationId: location.json?.id,
      userId: roleClients.department_manager?.userId ?? null,
    }),
  );
  check(
    'create manager employee linked to the department manager user',
    manager.status === 201,
    String(manager.status),
  );
  const staff = await admin.api(
    'POST',
    '/employees',
    employeeBody({
      employeeCode: 'E2E-S1',
      fullName: 'Test Staff',
      email: 'e2e-staff@example.test',
      departmentId: department.json?.id,
      locationId: location.json?.id,
      reportingManagerId: manager.json?.id,
    }),
  );
  check(
    'create staff employee reporting to the manager',
    staff.status === 201,
    String(staff.status),
  );
  const cycle = await admin.api('PATCH', `/employees/${manager.json?.id}`, {
    fullName: 'Test Manager',
    email: 'e2e-manager.employee@example.test',
    contactNumber: null,
    designation: null,
    departmentId: department.json?.id,
    locationId: location.json?.id,
    userId: roleClients.department_manager?.userId ?? null,
    reportingManagerId: staff.json?.id,
    expectedUpdatedAt: manager.json?.updatedAt,
  });
  check(
    'reporting cycle refused',
    cycle.json?.code === 'REPORTING_CYCLE',
    `${cycle.status} ${cycle.json?.code}`,
  );

  const otherDepartment = await admin.api('POST', '/departments', {
    code: 'E2EOPS',
    name: 'E2E Operations',
    description: null,
    managerEmployeeId: null,
  });
  const outsider = await admin.api(
    'POST',
    '/employees',
    employeeBody({
      employeeCode: 'E2E-O1',
      fullName: 'Other Person',
      email: 'e2e-other@example.test',
      departmentId: otherDepartment.json?.id,
    }),
  );
  const departmentManager = roleClients.department_manager?.client;
  if (departmentManager !== undefined) {
    const scoped = await departmentManager.api('GET', '/employees');
    const codes = (scoped.json?.items ?? []).map((employee) => employee.employeeCode);
    check(
      'department manager lists only own department',
      scoped.status === 200 && !codes.includes('E2E-O1') && codes.includes('E2E-S1'),
      codes.join(','),
    );
    const hidden = await departmentManager.api('GET', `/employees/${outsider.json?.id}`);
    check(
      "department manager gets 404 for another department's employee",
      hidden.status === 404,
      String(hidden.status),
    );
  }

  const edited = await admin.api('PATCH', `/departments/${department.json?.id}`, {
    name: 'E2E Finance and Accounts',
    description: 'Synthetic',
    managerEmployeeId: manager.json?.id,
    expectedUpdatedAt: department.json?.updatedAt,
  });
  check('edit department and set head', edited.status === 200, String(edited.status));
  const stale = await admin.api('PATCH', `/departments/${department.json?.id}`, {
    name: 'Stale edit',
    description: null,
    managerEmployeeId: null,
    expectedUpdatedAt: department.json?.updatedAt,
  });
  check('stale edit refused', stale.status === 409 && stale.json?.code === 'STALE_UPDATE');
  const blocked = await admin.api('PATCH', `/departments/${department.json?.id}/status`, {
    isActive: false,
    expectedUpdatedAt: edited.json?.updatedAt,
  });
  check(
    'department with employees cannot be deactivated',
    blocked.json?.code === 'DEPARTMENT_HAS_EMPLOYEES',
  );
  const headBlocked = await admin.api('PATCH', `/employees/${manager.json?.id}/status`, {
    isActive: false,
    expectedUpdatedAt: manager.json?.updatedAt,
  });
  check(
    'head of department cannot be deactivated',
    headBlocked.json?.code === 'EMPLOYEE_MANAGES_DEPARTMENT',
  );
  const staffOff = await admin.api('PATCH', `/employees/${outsider.json?.id}/status`, {
    isActive: false,
    expectedUpdatedAt: outsider.json?.updatedAt,
  });
  check(
    'deactivate employee',
    staffOff.status === 200 && staffOff.json?.isActive === false,
    String(staffOff.status),
  );
  const categoryOff = await admin.api('PATCH', `/asset-categories/${category.json?.id}/status`, {
    isActive: false,
    expectedUpdatedAt: category.json?.updatedAt,
  });
  check('deactivate category', categoryOff.status === 200, String(categoryOff.status));
  const inactive = await admin.api('GET', '/asset-categories?isActive=false');
  check(
    'inactive filter lists the deactivated category',
    (inactive.json?.items ?? []).some((item) => item.code === 'E2ELAP'),
  );
  const unknownField = await admin.api('POST', '/locations', {
    code: 'E2EX',
    name: 'X',
    address: null,
    isActive: false,
  });
  check('unknown request field refused', unknownField.status === 400, String(unknownField.status));
  const error = unknownField.json ?? {};
  check(
    'error has code and trace id, no stack',
    typeof error.code === 'string' &&
      typeof error.traceId === 'string' &&
      !JSON.stringify(error).includes('stack'),
  );

  results.start('Pages');
  for (const [path, text] of [
    ['/departments', 'E2E Finance and Accounts'],
    ['/locations', 'E2E Head Office'],
    ['/employees', 'Test Manager'],
    ['/asset-categories?isActive=false', 'E2E Laptop'],
    [`/departments/${department.json?.id}`, 'E2E Finance and Accounts'],
    [`/employees/${staff.json?.id}`, 'Test Staff'],
    ['/users', 'e2e-employee@example.test'],
    ['/profile', adminEmail],
  ]) {
    const response = await admin.page(path);
    check(
      `page ${path.split('?')[0]} renders with data`,
      response.status === 200 && response.html.includes(text),
      String(response.status),
    );
  }
  const missing = await admin.page('/departments/00000000-0000-4000-8000-000000000000');
  check('unknown record page answers HTTP 404', missing.status === 404, String(missing.status));
  const malformed = await admin.page('/departments/not-a-uuid');
  check(
    'malformed record id page answers HTTP 404',
    malformed.status === 404,
    String(malformed.status),
  );

  results.start('Deactivating a signed-in user');
  const support = roleClients.it_support;
  check(
    'it_support is signed in before deactivation',
    (await support.client.api('GET', '/auth/me')).status === 200,
  );
  const current = await admin.api('GET', `/users/${support.userId}`);
  const off = await admin.api('PATCH', `/users/${support.userId}/status`, {
    isActive: false,
    expectedUpdatedAt: current.json?.updatedAt,
  });
  check(
    'admin deactivates the signed-in it_support user',
    off.status === 200 && off.json?.isActive === false,
  );
  check(
    "deactivated user's next request is refused",
    (await support.client.api('GET', '/auth/me')).status === 401,
  );
  check(
    'deactivated user cannot refresh the session',
    (await support.client.api('POST', '/auth/refresh')).status === 401,
  );
  const selfOff = await admin.api('PATCH', `/users/${me.json?.id}/status`, {
    isActive: false,
    expectedUpdatedAt: new Date().toISOString(),
  });
  check('admin cannot deactivate own account', selfOff.status === 409, String(selfOff.status));

  return {
    admin,
    adminUserId: me.json?.id,
    roleClients,
    department: edited.json,
    otherDepartment: otherDepartment.json,
    location: location.json,
    manager: manager.json,
    staff: staff.json,
  };
}

/** Last scenario of every run: signing out ends the session. */
export async function runSignOut({ results, admin }) {
  results.start('Sign-out');
  results.check('logout', (await admin.api('POST', '/auth/logout')).status === 204);
  results.check(
    'after logout the API refuses',
    (await admin.api('GET', '/auth/me')).status === 401,
  );
}
