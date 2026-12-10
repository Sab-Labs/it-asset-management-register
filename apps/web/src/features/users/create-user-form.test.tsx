import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Role, User } from '@/lib/api-types';
import { apiError, mockFetchSequence } from '@/testing/fetch-mock';
import { CreateUserForm } from './create-user-form';

const router = { replace: vi.fn(), refresh: vi.fn(), push: vi.fn() };

vi.mock('next/navigation', () => ({
  useRouter: () => router,
  usePathname: () => '/users',
}));

const ROLES: readonly Role[] = [
  { code: 'asset_manager', name: 'Asset Manager', isSystem: true, permissions: [] },
  { code: 'employee', name: 'Employee', isSystem: true, permissions: [] },
];

const USER: User = {
  id: 'user-1',
  email: 'person@example.test',
  isActive: true,
  mustChangePassword: false,
  isLocked: false,
  lastLoginAt: null,
  roles: [{ code: 'employee', name: 'Employee' }],
  employee: null,
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-02T00:00:00.000Z',
};

beforeEach(() => {
  router.push.mockReset();
  router.refresh.mockReset();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('CreateUserForm', () => {
  function fillBasics(): void {
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'new@example.test' } });
    fireEvent.change(screen.getByLabelText('Temporary password'), {
      target: { value: 'synthetic-Temp-01' },
    });
  }

  it('requires a role before calling the API', async () => {
    const { calls } = mockFetchSequence({ status: 201, body: USER });
    render(<CreateUserForm roles={ROLES} />);
    fillBasics();
    fireEvent.click(screen.getByRole('button', { name: 'Create user' }));
    expect((await screen.findByRole('alert')).textContent).toMatch(/at least one role/);
    expect(calls).toHaveLength(0);
  });

  it('creates the user and opens their page', async () => {
    const { calls } = mockFetchSequence({ status: 201, body: USER });
    render(<CreateUserForm roles={ROLES} />);
    fillBasics();
    fireEvent.click(screen.getByLabelText(/Asset Manager/));
    fireEvent.click(screen.getByRole('button', { name: 'Create user' }));
    await waitFor(() => expect(router.push).toHaveBeenCalledWith('/users/user-1?created=1'));
    expect(calls[0]).toEqual({
      url: '/api/v1/users',
      method: 'POST',
      body: {
        email: 'new@example.test',
        temporaryPassword: 'synthetic-Temp-01',
        roleCodes: ['asset_manager'],
      },
    });
  });

  it('fills in a generated password', () => {
    render(<CreateUserForm roles={ROLES} />);
    fireEvent.click(screen.getByRole('button', { name: 'Generate password' }));
    expect(screen.getByLabelText<HTMLInputElement>('Temporary password').value).toHaveLength(16);
  });

  it('shows the reason when the email is taken', async () => {
    mockFetchSequence({ status: 409, body: apiError('EMAIL_TAKEN') });
    render(<CreateUserForm roles={ROLES} />);
    fillBasics();
    fireEvent.click(screen.getByLabelText(/Employee/));
    fireEvent.click(screen.getByRole('button', { name: 'Create user' }));
    expect((await screen.findByRole('alert')).textContent).toMatch(/already uses this email/);
  });
});
