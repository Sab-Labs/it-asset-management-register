import { cleanup, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Assignment, Department, Employee, Location, User } from '@/lib/api-types';
import { apiError } from '@/testing/fetch-mock';
import {
  mockApi,
  pageExit,
  pageOf,
  params,
  renderPage,
  reply,
  userWith,
} from '@/testing/page-harness';
import EmployeePage from './page';

vi.mock('next/navigation', async () => (await import('@/testing/page-harness')).navigation);
vi.mock('next/headers', async () => (await import('@/testing/page-harness')).headers);
vi.mock('next/link', async () => (await import('@/testing/page-harness')).link);

afterEach(() => {
  cleanup();
});

const ID = '00000000-0000-4000-8000-00000000e001';
const OTHER_ID = '00000000-0000-4000-8000-00000000e002';
const USER_ID = '00000000-0000-4000-8000-00000000a002';
const MANAGE = 'admin.employees.manage';
const READ_ASSIGNMENTS = 'assignments.read';
const STAMP = '2026-12-01T10:00:00.000Z';

const employee: Employee = {
  id: ID,
  employeeCode: 'E-001',
  fullName: 'Alex Example',
  email: 'alex@example.test',
  contactNumber: '+00 0000 0000',
  designation: 'Engineer',
  department: { id: '00000000-0000-4000-8000-00000000d009', name: 'Archive' },
  location: null,
  reportingManager: { id: OTHER_ID, name: 'Sam Sample' },
  userId: USER_ID,
  userEmail: 'alex@example.test',
  isActive: true,
  createdAt: STAMP,
  updatedAt: STAMP,
};

const department: Department = {
  id: '00000000-0000-4000-8000-00000000d001',
  code: 'FIN',
  name: 'Finance',
  description: null,
  managerEmployeeId: null,
  managerName: null,
  activeEmployeeCount: 1,
  isActive: true,
  createdAt: STAMP,
  updatedAt: STAMP,
};

const location: Location = {
  id: '00000000-0000-4000-8000-00000000c001',
  code: 'HQ',
  name: 'Head office',
  address: null,
  activeEmployeeCount: 1,
  isActive: true,
  createdAt: STAMP,
  updatedAt: STAMP,
};

const manager: Employee = {
  ...employee,
  id: OTHER_ID,
  employeeCode: 'E-002',
  fullName: 'Sam Sample',
  email: 'sam@example.test',
};

const account: User = {
  id: '00000000-0000-4000-8000-00000000a003',
  email: 'spare@example.test',
  isActive: true,
  mustChangePassword: false,
  isLocked: false,
  lastLoginAt: null,
  roles: [],
  employee: null,
  createdAt: STAMP,
  updatedAt: STAMP,
};

const assignment: Assignment = {
  id: '00000000-0000-4000-8000-00000000f001',
  status: 'active',
  asset: { id: '00000000-0000-4000-8000-00000000b001', assetTag: 'IT-0001', name: 'Laptop' },
  employee: { id: ID, employeeCode: 'E-001', fullName: 'Alex Example' },
  allocatedOn: '2026-12-01',
  condition: 'good',
  remarks: null,
  allocatedBy: null,
  allocatedAt: STAMP,
  decidedBy: null,
  decidedAt: null,
  decisionReason: null,
  acknowledgedAt: null,
  cancelledBy: null,
  cancelledAt: null,
  cancelReason: null,
  updatedAt: STAMP,
};

const choices = {
  '/departments': pageOf([department]),
  '/locations': pageOf([location]),
  '/employees': pageOf([employee, manager]),
  '/users': pageOf([account]),
};

describe('employee record page', () => {
  const props = { params: params({ employeeId: ID }), searchParams: params({}) };

  it('shows the details, allocations and the edit form to a manager', async () => {
    const api = mockApi({
      '/auth/me': userWith([MANAGE, READ_ASSIGNMENTS]),
      [`/employees/${ID}`]: employee,
      '/assignments': pageOf([assignment]),
      ...choices,
    });

    await renderPage(EmployeePage(props));

    expect(screen.getByRole('heading', { name: 'Alex Example' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'IT-0001 · Laptop' }).getAttribute('href')).toBe(
      `/assignments/${assignment.id}`,
    );
    expect(api.paths).toContain(`/assignments?employeeId=${ID}&pageSize=20`);
    expect(screen.getByRole('button', { name: 'Save changes' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Status' })).toBeTruthy();
    // The current but inactive department stays selectable; the employee cannot manage itself.
    expect(screen.getByRole('option', { name: 'Archive (inactive)' })).toBeTruthy();
    expect(screen.getByRole('option', { name: 'Sam Sample (E-002)' })).toBeTruthy();
    expect(screen.queryByRole('option', { name: 'Alex Example (E-001)' })).toBeNull();
    expect(screen.getByRole('option', { name: 'alex@example.test (inactive)' })).toBeTruthy();
    expect(screen.queryByText('Created.')).toBeNull();
  });

  it('shows the details read-only to a reader, without allocations or edit choices', async () => {
    const api = mockApi({
      '/auth/me': userWith(['employees.read']),
      [`/employees/${ID}`]: {
        ...employee,
        contactNumber: null,
        designation: null,
        department: null,
        reportingManager: null,
        userId: null,
        userEmail: null,
      },
    });

    await renderPage(EmployeePage(props));

    expect(screen.getByRole('heading', { name: 'Alex Example' })).toBeTruthy();
    expect(screen.getByText('None')).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Assets' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Save changes' })).toBeNull();
    expect(
      api.paths.some((path) =>
        ['/assignments', '/departments', '/locations', '/users', '/employees?'].some((prefix) =>
          path.startsWith(prefix),
        ),
      ),
    ).toBe(false);
  });

  it('shows an empty allocation list to a department reader', async () => {
    mockApi({
      '/auth/me': userWith(['assignments.read.department']),
      [`/employees/${ID}`]: employee,
      '/assignments': pageOf([]),
    });

    await renderPage(EmployeePage(props));

    expect(screen.getByText('No allocations')).toBeTruthy();
  });

  it('treats a refused allocation read as none', async () => {
    mockApi({
      '/auth/me': userWith([READ_ASSIGNMENTS]),
      [`/employees/${ID}`]: employee,
      '/assignments': reply(403, apiError('FORBIDDEN')),
    });

    await renderPage(EmployeePage(props));

    expect(screen.getByText('No allocations')).toBeTruthy();
  });

  it('keeps the edit form usable when the choice lists cannot be read', async () => {
    mockApi({
      '/auth/me': userWith([MANAGE]),
      [`/employees/${ID}`]: { ...employee, userId: USER_ID, userEmail: null },
      '/departments': reply(403, apiError('FORBIDDEN')),
      '/locations': reply(403, apiError('FORBIDDEN')),
      '/employees': reply(403, apiError('FORBIDDEN')),
      '/users': reply(403, apiError('FORBIDDEN')),
    });

    await renderPage(EmployeePage(props));

    expect(screen.getByRole('button', { name: 'Save changes' })).toBeTruthy();
    expect(screen.getByRole('option', { name: 'Linked account (inactive)' })).toBeTruthy();
  });

  it('confirms a record that was just created', async () => {
    mockApi({
      '/auth/me': userWith(['employees.read']),
      [`/employees/${ID}`]: employee,
    });

    await renderPage(
      EmployeePage({ params: params({ employeeId: ID }), searchParams: params({ created: '1' }) }),
    );

    expect(screen.getByText('Created.')).toBeTruthy();
  });

  it('says access is denied on a 403', async () => {
    mockApi({ '/auth/me': userWith([]), [`/employees/${ID}`]: reply(403, apiError('FORBIDDEN')) });

    await renderPage(EmployeePage(props));

    expect(screen.getByText('You do not have access to this page')).toBeTruthy();
  });

  it('shows not-found for an unknown or out-of-scope employee', async () => {
    mockApi({
      '/auth/me': userWith([MANAGE]),
      [`/employees/${ID}`]: reply(404, apiError('NOT_FOUND')),
    });

    expect(await pageExit(EmployeePage(props))).toBe('notFound');
  });
});
