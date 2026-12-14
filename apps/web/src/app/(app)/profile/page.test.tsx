import { cleanup, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { User } from '@/lib/api-types';
import { apiError } from '@/testing/fetch-mock';
import { mockApi, pageExit, renderPage, reply } from '@/testing/page-harness';
import ProfilePage from './page';

vi.mock('next/navigation', async () => (await import('@/testing/page-harness')).navigation);
vi.mock('next/headers', async () => (await import('@/testing/page-harness')).headers);
vi.mock('next/link', async () => (await import('@/testing/page-harness')).link);

afterEach(() => {
  cleanup();
});

const STAMP = '2026-12-01T10:00:00.000Z';

const profile: User = {
  id: '00000000-0000-4000-8000-0000000000a1',
  email: 'person@example.test',
  isActive: true,
  mustChangePassword: false,
  isLocked: false,
  lastLoginAt: null,
  roles: [{ code: 'employee', name: 'Employee' }],
  employee: {
    id: '00000000-0000-4000-8000-0000000000e1',
    employeeCode: 'E-TEST',
    fullName: 'Test Person',
    designation: null,
    contactNumber: '+00 0000 0000',
    departmentId: null,
    departmentName: null,
  },
  createdAt: STAMP,
  updatedAt: STAMP,
};

describe('profile page', () => {
  it('shows the account, the employee record and the contact form', async () => {
    mockApi({ '/profile': profile });

    await renderPage(ProfilePage());

    expect(screen.getByRole('heading', { name: 'My profile' })).toBeTruthy();
    expect(screen.getByText('person@example.test')).toBeTruthy();
    expect(screen.getByText('Test Person')).toBeTruthy();
    expect(screen.getByText('E-TEST')).toBeTruthy();
    expect(screen.getAllByText('—').length).toBe(2);
    expect(screen.getByRole('link', { name: 'Change password' }).getAttribute('href')).toBe(
      '/change-password',
    );
    expect(screen.getByRole('button', { name: 'Save' })).toBeTruthy();
  });

  it('explains a missing employee record and offers no contact form', async () => {
    mockApi({ '/profile': { ...profile, employee: null } });

    await renderPage(ProfilePage());

    expect(
      screen.getByText(
        'No employee record is linked to your account. Ask an administrator to link one.',
      ),
    ).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Contact details' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Save' })).toBeNull();
  });

  it('says access is denied on a 403', async () => {
    mockApi({ '/profile': reply(403, apiError('FORBIDDEN')) });

    await renderPage(ProfilePage());

    expect(screen.getByText('You do not have access to this page')).toBeTruthy();
  });

  it('sends a lost session to sign-in', async () => {
    mockApi({ '/profile': reply(401, apiError('UNAUTHENTICATED')) });

    expect(await pageExit(ProfilePage())).toBe('/login');
  });
});
