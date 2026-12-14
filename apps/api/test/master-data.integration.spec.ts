import { randomUUID } from 'node:crypto';
import request from 'supertest';
import type TestAgent from 'supertest/lib/agent';
import { createTestApp, createTestUser, resetDatabase, signIn } from './support/test-app';
import type { TestApp } from './support/test-app';

const ROLE_CODES = ['super_admin', 'asset_manager', 'it_support', 'department_manager', 'employee'];
const ADMIN_EMAIL = 'admin@example.test';

interface Entity {
  id: string;
  code?: string;
  employeeCode?: string;
  name?: string;
  isActive: boolean;
  updatedAt: string;
  [key: string]: unknown;
}

interface List {
  items: Entity[];
  totalItems: number;
  totalPages: number;
}

describe('master data endpoints', () => {
  let testApp: TestApp;
  let admin: TestAgent;

  beforeAll(async () => {
    testApp = await createTestApp();
  });

  beforeEach(async () => {
    await resetDatabase(testApp.prisma);
    await createTestUser(testApp.prisma, { email: ADMIN_EMAIL, roleCodes: ['super_admin'] });
    admin = await signIn(testApp.server, ADMIN_EMAIL);
  });

  afterAll(async () => {
    await testApp.app.close();
  });

  async function createDepartment(code = 'IT', name = 'Information Technology'): Promise<Entity> {
    const response = await admin
      .post('/api/v1/departments')
      .send({ code, name, description: null, managerEmployeeId: null });
    expect(response.status).toBe(201);
    return response.body as Entity;
  }

  async function createLocation(code = 'BLR', name = 'Bengaluru'): Promise<Entity> {
    const response = await admin.post('/api/v1/locations').send({ code, name, address: null });
    expect(response.status).toBe(201);
    return response.body as Entity;
  }

  function employeeBody(overrides: Record<string, unknown> = {}): Record<string, unknown> {
    return {
      employeeCode: 'E-1',
      fullName: 'Synthetic Person',
      email: 'person@example.test',
      contactNumber: null,
      designation: null,
      departmentId: null,
      locationId: null,
      reportingManagerId: null,
      userId: null,
      ...overrides,
    };
  }

  async function createEmployee(overrides: Record<string, unknown> = {}): Promise<Entity> {
    const response = await admin.post('/api/v1/employees').send(employeeBody(overrides));
    expect(response.status).toBe(201);
    return response.body as Entity;
  }

  function editableFields(employee: Entity): Record<string, unknown> {
    const reference = (value: unknown): string | null =>
      typeof value === 'object' && value !== null && 'id' in value && typeof value.id === 'string'
        ? value.id
        : null;
    return {
      fullName: employee['fullName'],
      email: employee['email'],
      contactNumber: employee['contactNumber'],
      designation: employee['designation'],
      departmentId: reference(employee['department']),
      locationId: reference(employee['location']),
      reportingManagerId: reference(employee['reportingManager']),
      userId: employee['userId'],
      expectedUpdatedAt: employee.updatedAt,
    };
  }

  describe('who may call what', () => {
    const id = randomUUID();
    const reads = (path: string): [string, 'get', string, string[]][] => [
      [`list ${path}`, 'get', `/api/v1/${path}`, ROLE_CODES],
      [`read one of ${path}`, 'get', `/api/v1/${path}/${id}`, ROLE_CODES],
    ];
    const writes = (path: string): [string, 'post' | 'patch', string, string[]][] => [
      [`create ${path}`, 'post', `/api/v1/${path}`, ['super_admin']],
      [`update ${path}`, 'patch', `/api/v1/${path}/${id}`, ['super_admin']],
      [`change status of ${path}`, 'patch', `/api/v1/${path}/${id}/status`, ['super_admin']],
    ];
    const endpoints: [string, 'get' | 'post' | 'patch', string, string[]][] = [
      ...reads('departments'),
      ...writes('departments'),
      ...reads('locations'),
      ...writes('locations'),
      ...reads('asset-categories'),
      ...writes('asset-categories'),
      [
        'list employees',
        'get',
        '/api/v1/employees',
        ['super_admin', 'asset_manager', 'it_support', 'department_manager'],
      ],
      [
        'read an employee',
        'get',
        `/api/v1/employees/${id}`,
        ['super_admin', 'asset_manager', 'it_support', 'department_manager'],
      ],
      ...writes('employees'),
    ];
    const cases = endpoints.flatMap(([label, method, path, allowed]) =>
      ROLE_CODES.map((role): [string, string, typeof method, string, boolean] => [
        role,
        label,
        method,
        path,
        allowed.includes(role),
      ]),
    );

    it.each(cases)('%s trying to %s', async (role, _label, method, path, isAllowed) => {
      await createTestUser(testApp.prisma, { email: 'caller@example.test', roleCodes: [role] });
      const agent = await signIn(testApp.server, 'caller@example.test');

      const response = await agent[method](path);

      if (isAllowed) {
        expect([200, 400, 404]).toContain(response.status);
      } else {
        expect(response.status).toBe(403);
      }
    });

    it.each(endpoints)('nobody can %s without a session', async (_label, method, path) => {
      expect((await request(testApp.server)[method](path)).status).toBe(401);
    });
  });

  describe('departments', () => {
    it('creates, lists, reads and updates a department, recording each change', async () => {
      const manager = await createEmployee();
      const response = await admin.post('/api/v1/departments').send({
        code: ' it ',
        name: '  Information Technology ',
        description: '  ',
        managerEmployeeId: manager.id,
      });

      expect(response.status).toBe(201);
      const created = response.body as Entity;
      expect(created).toMatchObject({
        code: 'IT',
        name: 'Information Technology',
        description: null,
        managerEmployeeId: manager.id,
        managerName: 'Synthetic Person',
        activeEmployeeCount: 0,
        isActive: true,
      });

      const list = (await admin.get('/api/v1/departments?search=tech')).body as List;
      expect(list.items.map((item) => item.code)).toEqual(['IT']);
      expect((await admin.get(`/api/v1/departments/${created.id}`)).body).toMatchObject({
        code: 'IT',
      });

      const updated = await admin.patch(`/api/v1/departments/${created.id}`).send({
        name: 'IT Services',
        description: 'Runs the help desk',
        managerEmployeeId: null,
        expectedUpdatedAt: created.updatedAt,
      });
      expect(updated.status).toBe(200);
      expect(updated.body).toMatchObject({
        code: 'IT',
        name: 'IT Services',
        managerEmployeeId: null,
      });

      const actions = await testApp.prisma.auditLog.findMany({
        where: { entityType: 'department' },
        orderBy: { createdAt: 'asc' },
      });
      expect(actions.map((row) => row.action)).toEqual(['department.create', 'department.update']);
    });

    it('refuses a duplicate code, whatever its case', async () => {
      await createDepartment('IT');

      const response = await admin
        .post('/api/v1/departments')
        .send({ code: 'it', name: 'Other', description: null, managerEmployeeId: null });

      expect(response.status).toBe(409);
      expect(response.body).toMatchObject({ code: 'CODE_TAKEN' });
    });

    it('refuses an inactive or unknown manager', async () => {
      const former = await createEmployee();
      await admin
        .patch(`/api/v1/employees/${former.id}/status`)
        .send({ isActive: false, expectedUpdatedAt: former.updatedAt });

      for (const managerEmployeeId of [former.id, randomUUID()]) {
        const response = await admin
          .post('/api/v1/departments')
          .send({ code: 'IT', name: 'IT', description: null, managerEmployeeId });
        expect(response.status).toBe(400);
        expect(response.body).toMatchObject({ code: 'INVALID_MANAGER' });
      }
    });

    it('cannot be deactivated while it has active employees', async () => {
      const department = await createDepartment();
      const employee = await createEmployee({ departmentId: department.id });
      const current = (await admin.get(`/api/v1/departments/${department.id}`)).body as Entity;

      const refused = await admin
        .patch(`/api/v1/departments/${department.id}/status`)
        .send({ isActive: false, expectedUpdatedAt: current.updatedAt });
      expect(refused.status).toBe(409);
      expect(refused.body).toMatchObject({ code: 'DEPARTMENT_HAS_EMPLOYEES' });

      await admin
        .patch(`/api/v1/employees/${employee.id}/status`)
        .send({ isActive: false, expectedUpdatedAt: employee.updatedAt });
      const allowed = await admin
        .patch(`/api/v1/departments/${department.id}/status`)
        .send({ isActive: false, expectedUpdatedAt: current.updatedAt });
      expect(allowed.status).toBe(200);
      expect(allowed.body).toMatchObject({ isActive: false, activeEmployeeCount: 0 });

      const reactivated = await admin
        .patch(`/api/v1/departments/${department.id}/status`)
        .send({ isActive: true, expectedUpdatedAt: (allowed.body as Entity).updatedAt });
      expect(reactivated.body).toMatchObject({ isActive: true });
      expect(
        await testApp.prisma.auditLog.count({
          where: { action: { in: ['department.deactivate', 'department.activate'] } },
        }),
      ).toBe(2);
    });

    it('does nothing when the status is already as asked', async () => {
      const department = await createDepartment();

      const response = await admin
        .patch(`/api/v1/departments/${department.id}/status`)
        .send({ isActive: true, expectedUpdatedAt: department.updatedAt });

      expect(response.status).toBe(200);
      expect(
        await testApp.prisma.auditLog.count({ where: { action: 'department.activate' } }),
      ).toBe(0);
    });

    it('refuses stale edits and unknown ids, and has no delete', async () => {
      const department = await createDepartment();
      const stale = { expectedUpdatedAt: '2020-01-01T00:00:00.000Z' };

      const update = await admin
        .patch(`/api/v1/departments/${department.id}`)
        .send({ name: 'x', description: null, managerEmployeeId: null, ...stale });
      const status = await admin
        .patch(`/api/v1/departments/${department.id}/status`)
        .send({ isActive: false, ...stale });
      const unknown = await admin
        .patch(`/api/v1/departments/${randomUUID()}`)
        .send({ name: 'x', description: null, managerEmployeeId: null, ...stale });

      expect(update.body).toMatchObject({ code: 'STALE_UPDATE' });
      expect(status.body).toMatchObject({ code: 'STALE_UPDATE' });
      expect(unknown.status).toBe(404);
      expect((await admin.get(`/api/v1/departments/${randomUUID()}`)).status).toBe(404);
      expect((await admin.delete(`/api/v1/departments/${department.id}`)).status).toBe(404);
    });

    it.each([
      ['a code with spaces', { code: 'I T' }],
      ['a code too long', { code: 'X'.repeat(31) }],
      ['an empty name', { name: '   ' }],
      ['a long name', { name: 'x'.repeat(121) }],
      ['a long description', { description: 'x'.repeat(501) }],
      ['a malformed manager id', { managerEmployeeId: 'boss' }],
      ['an attempt to set isActive', { isActive: false }],
      ['an attempt to set the id', { id: randomUUID() }],
    ])('rejects %s on create', async (_label, override) => {
      const response = await admin.post('/api/v1/departments').send({
        code: 'IT',
        name: 'IT',
        description: null,
        managerEmployeeId: null,
        ...override,
      });

      expect(response.status).toBe(400);
      expect(response.body).toMatchObject({ code: 'VALIDATION_FAILED' });
    });

    it('does not let an update change the code', async () => {
      const department = await createDepartment();

      const response = await admin.patch(`/api/v1/departments/${department.id}`).send({
        code: 'HACK',
        name: 'IT',
        description: null,
        managerEmployeeId: null,
        expectedUpdatedAt: department.updatedAt,
      });

      expect(response.status).toBe(400);
    });

    it('filters by status, sorts and pages', async () => {
      await createDepartment('FIN', 'Finance');
      await createDepartment('HR', 'Human Resources');
      const ops = await createDepartment('OPS', 'Operations');
      await admin
        .patch(`/api/v1/departments/${ops.id}/status`)
        .send({ isActive: false, expectedUpdatedAt: ops.updatedAt });
      const codes = async (query: string): Promise<string[]> =>
        ((await admin.get(`/api/v1/departments?${query}`)).body as List).items.map(
          (item) => item.code ?? '',
        );

      expect(await codes('isActive=true')).toEqual(['FIN', 'HR']);
      expect(await codes('isActive=false')).toEqual(['OPS']);
      expect(await codes('sortBy=code&sortDirection=desc')).toEqual(['OPS', 'HR', 'FIN']);
      expect(await codes('sortBy=createdAt&pageSize=1&page=2')).toEqual(['HR']);
      for (const query of [
        'sortBy=description',
        'sortDirection=up',
        'isActive=1',
        'pageSize=500',
      ]) {
        expect((await admin.get(`/api/v1/departments?${query}`)).status).toBe(400);
      }
    });
  });

  describe('locations', () => {
    it('creates, updates and deactivates a location, refusing while employees are there', async () => {
      const location = await createLocation();
      expect(location).toMatchObject({ code: 'BLR', name: 'Bengaluru', address: null });
      const employee = await createEmployee({ locationId: location.id });

      const updated = await admin.patch(`/api/v1/locations/${location.id}`).send({
        name: 'Bengaluru HQ',
        address: '1 Synthetic Road',
        expectedUpdatedAt: location.updatedAt,
      });
      expect(updated.body).toMatchObject({
        name: 'Bengaluru HQ',
        address: '1 Synthetic Road',
        activeEmployeeCount: 1,
      });
      const current = updated.body as Entity;

      const refused = await admin
        .patch(`/api/v1/locations/${location.id}/status`)
        .send({ isActive: false, expectedUpdatedAt: current.updatedAt });
      expect(refused.body).toMatchObject({ code: 'LOCATION_HAS_EMPLOYEES' });

      await admin
        .patch(`/api/v1/employees/${employee.id}/status`)
        .send({ isActive: false, expectedUpdatedAt: employee.updatedAt });
      const allowed = await admin
        .patch(`/api/v1/locations/${location.id}/status`)
        .send({ isActive: false, expectedUpdatedAt: current.updatedAt });
      expect(allowed.body).toMatchObject({ isActive: false });

      const actions = await testApp.prisma.auditLog.findMany({
        where: { entityType: 'location' },
        orderBy: { createdAt: 'asc' },
      });
      expect(actions.map((row) => row.action)).toEqual([
        'location.create',
        'location.update',
        'location.deactivate',
      ]);
    });

    it('refuses a duplicate code, a stale edit and an unknown id', async () => {
      const location = await createLocation();

      const duplicate = await admin
        .post('/api/v1/locations')
        .send({ code: 'blr', name: 'Other', address: null });
      const stale = await admin.patch(`/api/v1/locations/${location.id}`).send({
        name: 'x',
        address: null,
        expectedUpdatedAt: '2020-01-01T00:00:00.000Z',
      });
      const unknown = await admin.get(`/api/v1/locations/${randomUUID()}`);

      expect(duplicate.body).toMatchObject({ code: 'CODE_TAKEN' });
      expect(stale.body).toMatchObject({ code: 'STALE_UPDATE' });
      expect(unknown.status).toBe(404);
      expect(
        (
          await admin
            .patch(`/api/v1/locations/${randomUUID()}/status`)
            .send({ isActive: false, expectedUpdatedAt: location.updatedAt })
        ).status,
      ).toBe(404);
    });

    it('reads one location and ignores a status that is already as asked', async () => {
      const location = await createLocation();

      const read = await admin.get(`/api/v1/locations/${location.id}`);
      const same = await admin
        .patch(`/api/v1/locations/${location.id}/status`)
        .send({ isActive: true, expectedUpdatedAt: location.updatedAt });

      expect(read.body).toMatchObject({ id: location.id, code: 'BLR' });
      expect(same.status).toBe(200);
      expect(await testApp.prisma.auditLog.count({ where: { action: 'location.activate' } })).toBe(
        0,
      );
    });

    it('lists with search, filters and sorting', async () => {
      await createLocation('BLR', 'Bengaluru');
      await createLocation('MUM', 'Mumbai');

      const list = (await admin.get('/api/v1/locations?search=mum')).body as List;
      const sorted = (await admin.get('/api/v1/locations?sortBy=code&sortDirection=desc'))
        .body as List;

      expect(list.items.map((item) => item.code)).toEqual(['MUM']);
      expect(sorted.items.map((item) => item.code)).toEqual(['MUM', 'BLR']);
      expect(((await admin.get('/api/v1/locations?isActive=false')).body as List).items).toEqual(
        [],
      );
    });
  });

  describe('asset categories', () => {
    const fields = [
      { key: 'ramGb', label: 'RAM (GB)', type: 'number', required: true },
      { key: 'purchasedOn', label: 'Purchased on', type: 'date', required: false },
    ];

    it('lists the 15 seeded default categories to every role', async () => {
      await createTestUser(testApp.prisma, { email: 'staff@example.test' });
      const staff = await signIn(testApp.server, 'staff@example.test');

      const response = await staff.get('/api/v1/asset-categories?pageSize=100');

      expect(response.status).toBe(200);
      const body = response.body as List;
      expect(body.totalItems).toBe(15);
      expect(body.items.every((item) => item['isSystem'] === true)).toBe(true);
      expect(body.items.map((item) => item.name)).toContain('Software License');
    });

    it('creates and updates a category with custom fields', async () => {
      const response = await admin.post('/api/v1/asset-categories').send({
        code: 'smart_watch',
        name: 'Smart Watch',
        description: 'Wearables',
        customFieldDefinitions: fields,
      });

      expect(response.status).toBe(201);
      const created = response.body as Entity;
      expect(created).toMatchObject({
        code: 'SMART_WATCH',
        isSystem: false,
        customFieldDefinitions: fields,
      });

      const updated = await admin.patch(`/api/v1/asset-categories/${created.id}`).send({
        name: 'Smartwatch',
        description: null,
        customFieldDefinitions: [],
        expectedUpdatedAt: created.updatedAt,
      });
      expect(updated.body).toMatchObject({ name: 'Smartwatch', customFieldDefinitions: [] });
      expect(await testApp.prisma.auditLog.count({ where: { entityType: 'asset_category' } })).toBe(
        2,
      );
    });

    it('lets a default category be edited and deactivated, and keeps its code', async () => {
      const laptop = ((await admin.get('/api/v1/asset-categories?search=laptop')).body as List)
        .items[0];
      if (laptop === undefined) {
        throw new Error('Seeded laptop category missing');
      }

      const updated = await admin.patch(`/api/v1/asset-categories/${laptop.id}`).send({
        name: 'Laptop',
        description: 'Company laptops',
        customFieldDefinitions: fields,
        expectedUpdatedAt: laptop.updatedAt,
      });
      const deactivated = await admin
        .patch(`/api/v1/asset-categories/${laptop.id}/status`)
        .send({ isActive: false, expectedUpdatedAt: (updated.body as Entity).updatedAt });

      expect(updated.status).toBe(200);
      expect(deactivated.body).toMatchObject({ code: 'LAPTOP', isActive: false, isSystem: true });
      expect(
        await testApp.prisma.auditLog.count({ where: { action: 'category.deactivate' } }),
      ).toBe(1);
    });

    it('refuses a duplicate code, a duplicate name in any case and duplicate field keys', async () => {
      const base = { description: null, customFieldDefinitions: [] };

      const code = await admin
        .post('/api/v1/asset-categories')
        .send({ ...base, code: 'LAPTOP', name: 'Notebook' });
      const name = await admin
        .post('/api/v1/asset-categories')
        .send({ ...base, code: 'NOTEBOOK', name: 'LAPTOP' });
      const keys = await admin.post('/api/v1/asset-categories').send({
        ...base,
        code: 'NEW',
        name: 'New',
        customFieldDefinitions: [fields[0], { ...fields[1], key: 'ramGB' }],
      });

      expect(code.body).toMatchObject({ code: 'CODE_TAKEN' });
      expect(name.body).toMatchObject({ code: 'NAME_TAKEN' });
      expect(keys.body).toMatchObject({ code: 'DUPLICATE_FIELD_KEY' });
    });

    it('refuses renaming onto another category and duplicate keys on update', async () => {
      const list = (await admin.get('/api/v1/asset-categories?sortBy=code')).body as List;
      const first = list.items[0];
      if (first === undefined) {
        throw new Error('No categories');
      }
      const body = {
        description: null,
        customFieldDefinitions: [],
        expectedUpdatedAt: first.updatedAt,
      };

      const rename = await admin
        .patch(`/api/v1/asset-categories/${first.id}`)
        .send({ ...body, name: 'laptop' });
      const keys = await admin.patch(`/api/v1/asset-categories/${first.id}`).send({
        ...body,
        name: first.name,
        customFieldDefinitions: [fields[0], fields[0]],
      });
      const stale = await admin
        .patch(`/api/v1/asset-categories/${first.id}`)
        .send({ ...body, name: first.name, expectedUpdatedAt: '2020-01-01T00:00:00.000Z' });

      expect(rename.body).toMatchObject({ code: 'NAME_TAKEN' });
      expect(keys.body).toMatchObject({ code: 'DUPLICATE_FIELD_KEY' });
      expect(stale.body).toMatchObject({ code: 'STALE_UPDATE' });
      expect((await admin.get(`/api/v1/asset-categories/${randomUUID()}`)).status).toBe(404);
    });

    it('reads one category, ignores a repeated status and refuses unknown ids', async () => {
      const created = (
        await admin.post('/api/v1/asset-categories').send({
          code: 'NEW',
          name: 'New',
          description: null,
          customFieldDefinitions: fields,
        })
      ).body as Entity;
      const body = {
        name: 'New',
        description: null,
        customFieldDefinitions: [],
        expectedUpdatedAt: created.updatedAt,
      };

      const read = await admin.get(`/api/v1/asset-categories/${created.id}`);
      const same = await admin
        .patch(`/api/v1/asset-categories/${created.id}/status`)
        .send({ isActive: true, expectedUpdatedAt: created.updatedAt });
      const unknownUpdate = await admin
        .patch(`/api/v1/asset-categories/${randomUUID()}`)
        .send(body);
      const unknownStatus = await admin
        .patch(`/api/v1/asset-categories/${randomUUID()}/status`)
        .send({ isActive: false, expectedUpdatedAt: created.updatedAt });

      expect(read.body).toMatchObject({ code: 'NEW', customFieldDefinitions: fields });
      expect(same.status).toBe(200);
      expect(unknownUpdate.status).toBe(404);
      expect(unknownStatus.status).toBe(404);
    });

    it.each([
      ['a field with an unknown type', [{ ...fields[0], type: 'html' }]],
      ['a field key with spaces', [{ ...fields[0], key: 'ram gb' }]],
      ['a field with an extra property', [{ ...fields[0], defaultValue: 'x' }]],
      ['a field missing required', [{ key: 'a', label: 'A', type: 'text' }]],
      ['a field that is not an object', ['ramGb']],
      [
        'more than 20 fields',
        Array.from({ length: 21 }, (_, index) => ({ ...fields[0], key: `f${String(index)}` })),
      ],
    ])('rejects %s', async (_label, customFieldDefinitions) => {
      const response = await admin.post('/api/v1/asset-categories').send({
        code: 'NEW',
        name: 'New',
        description: null,
        customFieldDefinitions,
      });

      expect(response.status).toBe(400);
      expect(response.body).toMatchObject({ code: 'VALIDATION_FAILED' });
    });
  });

  describe('employees', () => {
    it('creates an employee with every reference and records which fields changed', async () => {
      const department = await createDepartment();
      const location = await createLocation();
      const manager = await createEmployee({ employeeCode: 'E-0', email: 'boss@example.test' });
      const user = await createTestUser(testApp.prisma, { email: 'login@example.test' });

      const created = await createEmployee({
        employeeCode: 'e-1',
        email: 'Person@Example.Test',
        contactNumber: '+91 98765 43210',
        designation: 'Analyst',
        departmentId: department.id,
        locationId: location.id,
        reportingManagerId: manager.id,
        userId: user.id,
      });

      expect(created).toMatchObject({
        employeeCode: 'E-1',
        email: 'person@example.test',
        department: { id: department.id, name: 'Information Technology' },
        location: { id: location.id, name: 'Bengaluru' },
        reportingManager: { id: manager.id, name: 'Synthetic Person' },
        userId: user.id,
        userEmail: 'login@example.test',
        isActive: true,
      });

      const updated = await admin
        .patch(`/api/v1/employees/${created.id}`)
        .send({ ...editableFields(created), designation: 'Lead', contactNumber: null });
      expect(updated.status).toBe(200);
      const audit = await testApp.prisma.auditLog.findFirstOrThrow({
        where: { action: 'employee.update' },
      });
      expect(audit.metadata).toEqual({ changedFields: ['contactNumber', 'designation'] });
      expect(JSON.stringify(audit)).not.toContain('98765');
    });

    it('refuses duplicate codes and emails, and a user linked twice', async () => {
      const user = await createTestUser(testApp.prisma, { email: 'login@example.test' });
      await createEmployee({ userId: user.id });

      const code = await admin
        .post('/api/v1/employees')
        .send(employeeBody({ email: 'other@example.test' }));
      const email = await admin
        .post('/api/v1/employees')
        .send(employeeBody({ employeeCode: 'E-2', email: 'PERSON@example.test' }));
      const linked = await admin
        .post('/api/v1/employees')
        .send(employeeBody({ employeeCode: 'E-3', email: 'third@example.test', userId: user.id }));
      const ghost = await admin
        .post('/api/v1/employees')
        .send(
          employeeBody({ employeeCode: 'E-4', email: 'fourth@example.test', userId: randomUUID() }),
        );

      expect(code.body).toMatchObject({ code: 'CODE_TAKEN' });
      expect(email.body).toMatchObject({ code: 'EMAIL_TAKEN' });
      expect(linked.body).toMatchObject({ code: 'USER_ALREADY_LINKED' });
      expect(ghost.body).toMatchObject({ code: 'INVALID_USER' });
    });

    it('refuses inactive or unknown departments, locations and managers', async () => {
      const department = await createDepartment();
      const location = await createLocation();
      await admin
        .patch(`/api/v1/departments/${department.id}/status`)
        .send({ isActive: false, expectedUpdatedAt: department.updatedAt });
      await admin
        .patch(`/api/v1/locations/${location.id}/status`)
        .send({ isActive: false, expectedUpdatedAt: location.updatedAt });

      const cases: [Record<string, unknown>, string][] = [
        [{ departmentId: department.id }, 'INVALID_DEPARTMENT'],
        [{ departmentId: randomUUID() }, 'INVALID_DEPARTMENT'],
        [{ locationId: location.id }, 'INVALID_LOCATION'],
        [{ locationId: randomUUID() }, 'INVALID_LOCATION'],
        [{ reportingManagerId: randomUUID() }, 'INVALID_MANAGER'],
      ];
      for (const [override, code] of cases) {
        const response = await admin.post('/api/v1/employees').send(employeeBody(override));
        expect(response.status).toBe(400);
        expect(response.body).toMatchObject({ code });
      }
    });

    it('keeps an existing reference to a since-deactivated department editable', async () => {
      const department = await createDepartment();
      const employee = await createEmployee({ departmentId: department.id });
      await testApp.prisma.department.update({
        where: { id: department.id },
        data: { isActive: false },
      });

      const response = await admin
        .patch(`/api/v1/employees/${employee.id}`)
        .send({ ...editableFields(employee), designation: 'Analyst' });

      expect(response.status).toBe(200);
    });

    it('refuses reporting loops', async () => {
      const ceo = await createEmployee({ employeeCode: 'CEO', email: 'ceo@example.test' });
      const cto = await createEmployee({
        employeeCode: 'CTO',
        email: 'cto@example.test',
        reportingManagerId: ceo.id,
      });
      const dev = await createEmployee({
        employeeCode: 'DEV',
        email: 'dev@example.test',
        reportingManagerId: cto.id,
      });

      const self = await admin
        .patch(`/api/v1/employees/${ceo.id}`)
        .send({ ...editableFields(ceo), reportingManagerId: ceo.id });
      const loop = await admin
        .patch(`/api/v1/employees/${ceo.id}`)
        .send({ ...editableFields(ceo), reportingManagerId: dev.id });

      expect(self.body).toMatchObject({ code: 'REPORTING_CYCLE' });
      expect(loop.body).toMatchObject({ code: 'REPORTING_CYCLE' });
      const stored = await testApp.prisma.employee.findUniqueOrThrow({ where: { id: ceo.id } });
      expect(stored.reportingManagerId).toBeNull();
    });

    it('cannot deactivate someone who heads an active department', async () => {
      const manager = await createEmployee();
      await admin
        .post('/api/v1/departments')
        .send({ code: 'IT', name: 'IT', description: null, managerEmployeeId: manager.id });

      const response = await admin
        .patch(`/api/v1/employees/${manager.id}/status`)
        .send({ isActive: false, expectedUpdatedAt: manager.updatedAt });

      expect(response.status).toBe(409);
      expect(response.body).toMatchObject({ code: 'EMPLOYEE_MANAGES_DEPARTMENT' });
    });

    it('deactivates and reactivates an employee, and refuses stale or unknown targets', async () => {
      const employee = await createEmployee();

      const off = await admin
        .patch(`/api/v1/employees/${employee.id}/status`)
        .send({ isActive: false, expectedUpdatedAt: employee.updatedAt });
      const same = await admin
        .patch(`/api/v1/employees/${employee.id}/status`)
        .send({ isActive: false, expectedUpdatedAt: (off.body as Entity).updatedAt });
      const on = await admin
        .patch(`/api/v1/employees/${employee.id}/status`)
        .send({ isActive: true, expectedUpdatedAt: (off.body as Entity).updatedAt });
      const stale = await admin
        .patch(`/api/v1/employees/${employee.id}`)
        .send({ ...editableFields(employee) });
      const unknown = await admin
        .patch(`/api/v1/employees/${randomUUID()}/status`)
        .send({ isActive: true, expectedUpdatedAt: employee.updatedAt });

      expect(off.body).toMatchObject({ isActive: false });
      expect(same.status).toBe(200);
      expect(on.body).toMatchObject({ isActive: true });
      expect(stale.body).toMatchObject({ code: 'STALE_UPDATE' });
      expect(unknown.status).toBe(404);
      expect(
        await testApp.prisma.auditLog.count({
          where: { action: { in: ['employee.deactivate', 'employee.activate'] } },
        }),
      ).toBe(2);
    });

    it('filters by department, location, status and search, and sorts', async () => {
      const it = await createDepartment('IT', 'IT');
      const hr = await createDepartment('HR', 'HR');
      const blr = await createLocation();
      await createEmployee({ employeeCode: 'E-1', fullName: 'Asha', departmentId: it.id });
      await createEmployee({
        employeeCode: 'E-2',
        fullName: 'Bala',
        email: 'bala@example.test',
        departmentId: hr.id,
        locationId: blr.id,
      });
      const codes = async (query: string): Promise<string[]> =>
        ((await admin.get(`/api/v1/employees?${query}`)).body as List).items.map(
          (item) => item.employeeCode ?? '',
        );

      expect(await codes(`departmentId=${it.id}`)).toEqual(['E-1']);
      expect(await codes(`locationId=${blr.id}`)).toEqual(['E-2']);
      expect(await codes('search=bala')).toEqual(['E-2']);
      expect(await codes('isActive=false')).toEqual([]);
      expect(await codes('sortBy=fullName&sortDirection=desc')).toEqual(['E-2', 'E-1']);
      expect((await admin.get('/api/v1/employees?departmentId=it')).status).toBe(400);
    });

    it.each([
      ['a malformed email', { email: 'nope' }],
      ['letters in the contact number', { contactNumber: 'call me' }],
      ['a malformed department id', { departmentId: 'IT' }],
      ['an attempt to set the status', { employmentStatus: 'INACTIVE' }],
      ['a missing field', { fullName: undefined }],
    ])('rejects %s', async (_label, override) => {
      const response = await admin.post('/api/v1/employees').send(employeeBody(override));

      expect(response.status).toBe(400);
      expect(response.body).toMatchObject({ code: 'VALIDATION_FAILED' });
    });
  });

  // CC-02: a version check followed by a plain write lets simultaneous edits overwrite each other.
  describe('simultaneous edits of the same version', () => {
    const RACERS = 6;

    interface Raced {
      readonly status: number;
      readonly code: unknown;
      readonly name: unknown;
    }

    async function race(send: (index: number) => Promise<request.Response>): Promise<Raced[]> {
      const responses = await Promise.all(
        Array.from({ length: RACERS }, (_, index) => send(index)),
      );
      return responses.map((response) => {
        const body = response.body as Record<string, unknown>;
        return {
          status: response.status,
          code: body['code'],
          name: body['name'] ?? body['fullName'],
        };
      });
    }

    function expectOneWinner(results: readonly Raced[]): Raced {
      const winners = results.filter((result) => result.status === 200);
      const losers = results.filter((result) => result.status !== 200);
      expect(winners).toHaveLength(1);
      expect(
        losers.every((result) => result.status === 409 && result.code === 'STALE_UPDATE'),
      ).toBe(true);
      const [winner] = winners;
      if (winner === undefined) throw new Error('no winner');
      return winner;
    }

    it('keeps exactly one department edit and audits only that one', async () => {
      const department = await createDepartment();

      const results = await race((index) =>
        admin.patch(`/api/v1/departments/${department.id}`).send({
          name: `Racer ${String(index)}`,
          description: null,
          managerEmployeeId: null,
          expectedUpdatedAt: department.updatedAt,
        }),
      );

      const winner = expectOneWinner(results);
      const stored = await testApp.prisma.department.findUniqueOrThrow({
        where: { id: department.id },
      });
      expect(stored.name).toBe(winner.name);
      expect(await testApp.prisma.auditLog.count({ where: { action: 'department.update' } })).toBe(
        1,
      );
    });

    it('deactivates a location once when several requests race', async () => {
      const location = await createLocation();

      const results = await race(() =>
        admin
          .patch(`/api/v1/locations/${location.id}/status`)
          .send({ isActive: false, expectedUpdatedAt: location.updatedAt }),
      );

      expectOneWinner(results);
      expect(
        await testApp.prisma.auditLog.count({ where: { action: 'location.deactivate' } }),
      ).toBe(1);
    });

    it('keeps exactly one location edit', async () => {
      const location = await createLocation();

      const results = await race((index) =>
        admin.patch(`/api/v1/locations/${location.id}`).send({
          name: `Racer ${String(index)}`,
          address: null,
          expectedUpdatedAt: location.updatedAt,
        }),
      );

      const winner = expectOneWinner(results);
      const stored = await testApp.prisma.location.findUniqueOrThrow({
        where: { id: location.id },
      });
      expect(stored.name).toBe(winner.name);
      expect(await testApp.prisma.auditLog.count({ where: { action: 'location.update' } })).toBe(1);
    });

    it('keeps exactly one asset category edit', async () => {
      const created = await admin.post('/api/v1/asset-categories').send({
        code: 'race_cat',
        name: 'Race category',
        description: null,
        customFieldDefinitions: [],
      });
      const category = created.body as Entity;

      const results = await race((index) =>
        admin.patch(`/api/v1/asset-categories/${category.id}`).send({
          name: `Racer ${String(index)}`,
          description: null,
          customFieldDefinitions: [],
          expectedUpdatedAt: category.updatedAt,
        }),
      );

      const winner = expectOneWinner(results);
      const stored = await testApp.prisma.assetCategory.findUniqueOrThrow({
        where: { id: category.id },
      });
      expect(stored.name).toBe(winner.name);
      expect(await testApp.prisma.auditLog.count({ where: { action: 'category.update' } })).toBe(1);
    });

    it('keeps exactly one employee edit, refused as STALE_UPDATE, not a generic conflict', async () => {
      const employee = await createEmployee();

      const results = await race((index) =>
        admin
          .patch(`/api/v1/employees/${employee.id}`)
          .send({ ...editableFields(employee), fullName: `Racer ${String(index)}` }),
      );

      const winner = expectOneWinner(results);
      const stored = await testApp.prisma.employee.findUniqueOrThrow({
        where: { id: employee.id },
      });
      expect(stored.fullName).toBe(winner.name);
      expect(await testApp.prisma.auditLog.count({ where: { action: 'employee.update' } })).toBe(1);
    });
  });

  describe('a department manager', () => {
    let itDepartment: Entity;
    let hrDepartment: Entity;
    let colleague: Entity;
    let outsider: Entity;

    async function signInManager(departmentId: string | null): Promise<TestAgent> {
      const user = await createTestUser(testApp.prisma, {
        email: 'manager@example.test',
        roleCodes: ['department_manager'],
      });
      await createEmployee({
        employeeCode: 'MGR',
        email: 'manager@example.test',
        departmentId,
        userId: user.id,
      });
      return signIn(testApp.server, 'manager@example.test');
    }

    beforeEach(async () => {
      itDepartment = await createDepartment('IT', 'IT');
      hrDepartment = await createDepartment('HR', 'HR');
      colleague = await createEmployee({
        employeeCode: 'E-IT',
        email: 'it@example.test',
        departmentId: itDepartment.id,
      });
      outsider = await createEmployee({
        employeeCode: 'E-HR',
        email: 'hr@example.test',
        departmentId: hrDepartment.id,
      });
    });

    it('sees only employees of their own department', async () => {
      const manager = await signInManager(itDepartment.id);

      const list = (await manager.get('/api/v1/employees')).body as List;
      const other = (await manager.get(`/api/v1/employees?departmentId=${hrDepartment.id}`))
        .body as List;

      expect(list.items.map((item) => item.employeeCode).sort()).toEqual(['E-IT', 'MGR']);
      expect(other).toMatchObject({ items: [], totalItems: 0 });
      expect((await manager.get(`/api/v1/employees/${colleague.id}`)).status).toBe(200);
      const hidden = await manager.get(`/api/v1/employees/${outsider.id}`);
      expect(hidden.status).toBe(404);
      expect(hidden.body).toMatchObject({ code: 'NOT_FOUND' });
    });

    it('sees nobody when they belong to no department', async () => {
      const manager = await signInManager(null);

      expect(((await manager.get('/api/v1/employees')).body as List).totalItems).toBe(0);
      expect((await manager.get(`/api/v1/employees/${colleague.id}`)).status).toBe(404);
    });

    it('cannot change employees', async () => {
      const manager = await signInManager(itDepartment.id);

      const response = await manager
        .patch(`/api/v1/employees/${colleague.id}`)
        .send({ ...editableFields(colleague), designation: 'Changed' });

      expect(response.status).toBe(403);
    });
  });
});
