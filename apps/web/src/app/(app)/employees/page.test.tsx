import { cleanup, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Department, Employee, Location } from '@/lib/api-types';
import { apiError } from '@/testing/fetch-mock';
import { mockApi, pageOf, params, renderPage, reply, userWith } from '@/testing/page-harness';
import EmployeesPage from './page';

vi.mock('next/navigation', async () => (await import('@/testing/page-harness')).navigation);
vi.mock('next/headers', async () => (await import('@/testing/page-harness')).headers);
vi.mock('next/link', async () => (await import('@/testing/page-harness')).link);

afterEach(() => {
  cleanup();
});

const ID = '00000000-0000-4000-8000-00000000e001';
const DEPARTMENT_ID = '00000000-0000-4000-8000-00000000d001';
const LOCATION_ID = '00000000-0000-4000-8000-00000000c001';
const MANAGE = 'admin.employees.manage';
const READ_ALL = 'employees.read';
const STAMP = '2026-12-01T10:00:00.000Z';

const employee: Employee = {
  id: ID,
  employeeCode: 'E-001',
  fullName: 'Alex Example',
  email: 'alex@example.test',
  contactNumber: null,
  designation: 'Engineer',
  department: { id: DEPARTMENT_ID, name: 'Finance' },
  location: { id: LOCATION_ID, name: 'Head office' },
  reportingManager: null,
  userId: null,
  userEmail: null,
  isActive: true,
  createdAt: STAMP,
  updatedAt: STAMP,
};

const department: Department = {
  id: DEPARTMENT_ID,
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
  id: LOCATION_ID,
  code: 'HQ',
  name: 'Head office',
  address: null,
  activeEmployeeCount: 1,
  isActive: true,
  createdAt: STAMP,
  updatedAt: STAMP,
};

const lists = {
  '/departments': pageOf([department]),
  '/locations': pageOf([location]),
};

describe('employees list page', () => {
  it('shows everyone with both filters and New to a manager', async () => {
    mockApi({
      '/auth/me': userWith([MANAGE, READ_ALL]),
      '/employees': pageOf([employee]),
      ...lists,
    });

    await renderPage(EmployeesPage({ searchParams: params({}) }));

    expect(screen.getByText('Everyone in the organization.')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Alex Example' }).getAttribute('href')).toBe(
      `/employees/${ID}`,
    );
    expect(screen.getByRole('combobox', { name: 'Department' })).toBeTruthy();
    expect(screen.getByRole('option', { name: 'Finance (FIN)' })).toBeTruthy();
    expect(screen.getByRole('option', { name: 'Head office (HQ)' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'New employee' })).toBeTruthy();
  });

  it('limits a department reader to their department, without the department filter or New', async () => {
    mockApi({
      '/auth/me': userWith(['employees.read.department']),
      '/employees': pageOf([
        { ...employee, designation: null, department: null, location: null, isActive: false },
      ]),
      ...lists,
    });

    await renderPage(EmployeesPage({ searchParams: params({}) }));

    expect(screen.getByText('Employees in your department.')).toBeTruthy();
    expect(screen.queryByRole('combobox', { name: 'Department' })).toBeNull();
    expect(screen.getByRole('combobox', { name: 'Location' })).toBeTruthy();
    expect(screen.getAllByRole('cell', { name: '—' }).length).toBe(3);
    expect(screen.queryByRole('link', { name: 'New employee' })).toBeNull();
  });

  it('passes the department and location filters to the API', async () => {
    const api = mockApi({
      '/auth/me': userWith([READ_ALL]),
      '/employees': pageOf([]),
      ...lists,
    });

    await renderPage(
      EmployeesPage({
        searchParams: params({ departmentId: DEPARTMENT_ID, locationId: LOCATION_ID }),
      }),
    );

    expect(
      api.paths.some(
        (path) =>
          path.startsWith('/employees?') &&
          path.includes(`departmentId=${DEPARTMENT_ID}`) &&
          path.includes(`locationId=${LOCATION_ID}`),
      ),
    ).toBe(true);
    expect(screen.getByText('No employees found')).toBeTruthy();
  });

  it('says access is denied on a 403', async () => {
    mockApi({
      '/auth/me': userWith([]),
      '/employees': reply(403, apiError('FORBIDDEN')),
      ...lists,
    });

    await renderPage(EmployeesPage({ searchParams: params({}) }));

    expect(screen.getByText('You do not have access to this page')).toBeTruthy();
  });
});
