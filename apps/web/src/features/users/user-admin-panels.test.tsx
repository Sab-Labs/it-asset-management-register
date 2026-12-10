import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Role, User } from '@/lib/api-types';
import { apiError, mockFetchSequence } from '@/testing/fetch-mock';
import { EditEmailPanel, ResetPasswordPanel, RolesPanel, StatusPanel } from './user-admin-panels';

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

describe('EditEmailPanel', () => {
  it('sends the copy it was based on, so stale edits are refused', async () => {
    const { calls } = mockFetchSequence({ status: 200, body: USER });
    render(<EditEmailPanel user={USER} />);
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'renamed@example.test' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save email' }));
    expect(await screen.findByText('Email saved.')).toBeTruthy();
    expect(calls[0]).toEqual({
      url: '/api/v1/users/user-1',
      method: 'PATCH',
      body: { email: 'renamed@example.test', expectedUpdatedAt: USER.updatedAt },
    });
    expect(router.refresh).toHaveBeenCalled();
  });

  it('reports a stale copy', async () => {
    mockFetchSequence({ status: 409, body: apiError('STALE_UPDATE') });
    render(<EditEmailPanel user={USER} />);
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'renamed@example.test' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save email' }));
    expect((await screen.findByRole('alert')).textContent).toMatch(/Someone else changed/);
  });
});

describe('RolesPanel', () => {
  it('is read-only for your own account', () => {
    render(<RolesPanel user={USER} roles={ROLES} isSelf />);
    expect(screen.getByText('You cannot change your own roles.')).toBeTruthy();
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Save roles' }).disabled).toBe(
      true,
    );
  });

  it('replaces the role set', async () => {
    const { calls } = mockFetchSequence({ status: 200, body: USER });
    render(<RolesPanel user={USER} roles={ROLES} isSelf={false} />);
    const save = screen.getByRole<HTMLButtonElement>('button', { name: 'Save roles' });
    expect(save.disabled).toBe(true);
    fireEvent.click(screen.getByLabelText(/Asset Manager/));
    fireEvent.click(save);
    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0]).toEqual({
      url: '/api/v1/users/user-1/roles',
      method: 'PUT',
      body: { roleCodes: ['employee', 'asset_manager'], expectedUpdatedAt: USER.updatedAt },
    });
  });
});

describe('StatusPanel', () => {
  it('cannot change your own status', () => {
    render(<StatusPanel user={USER} isSelf />);
    expect(screen.queryByRole('button', { name: 'Deactivate user' })).toBeNull();
  });

  it('asks before deactivating, then sends the change', async () => {
    HTMLDialogElement.prototype.showModal ??= function showModal(this: HTMLDialogElement) {
      this.open = true;
    };
    HTMLDialogElement.prototype.close ??= function close(this: HTMLDialogElement) {
      this.open = false;
    };
    const { calls } = mockFetchSequence({ status: 200, body: USER });
    render(<StatusPanel user={USER} isSelf={false} />);
    fireEvent.click(screen.getByRole('button', { name: 'Deactivate user' }));
    expect(calls).toHaveLength(0);
    const dialog = screen.getByRole('dialog', { hidden: true });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Deactivate', hidden: true }));
    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0]?.body).toEqual({ isActive: false, expectedUpdatedAt: USER.updatedAt });
  });

  it('reports the last Super Admin refusal', async () => {
    mockFetchSequence({ status: 409, body: apiError('LAST_SUPER_ADMIN') });
    render(<StatusPanel user={USER} isSelf={false} />);
    fireEvent.click(screen.getByRole('button', { name: 'Deactivate user' }));
    const dialog = screen.getByRole('dialog', { hidden: true });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Deactivate', hidden: true }));
    expect((await screen.findByRole('alert')).textContent).toMatch(/LAST_SUPER_ADMIN/);
  });

  it('offers activation for an inactive user', () => {
    render(<StatusPanel user={{ ...USER, isActive: false }} isSelf={false} />);
    expect(screen.getByRole('button', { name: 'Activate user' })).toBeTruthy();
  });
});

describe('ResetPasswordPanel', () => {
  it('sends the temporary password', async () => {
    const { calls } = mockFetchSequence({ status: 204 });
    render(<ResetPasswordPanel user={USER} />);
    fireEvent.click(screen.getByRole('button', { name: 'Generate' }));
    fireEvent.click(screen.getByRole('button', { name: 'Reset password' }));
    expect(await screen.findByText(/Password reset/)).toBeTruthy();
    expect(calls[0]?.url).toBe('/api/v1/users/user-1/reset-password');
    expect(calls[0]?.body).toEqual({
      temporaryPassword: expect.stringMatching(/^.{16}$/) as unknown,
    });
  });
});
