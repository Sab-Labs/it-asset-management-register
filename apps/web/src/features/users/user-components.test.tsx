import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Role, User } from '@/lib/api-types';
import { apiError, mockFetchSequence } from '@/testing/fetch-mock';
import { ContactNumberForm } from './contact-number-form';
import { CreateUserForm } from './create-user-form';
import { EditEmailPanel, ResetPasswordPanel, RolesPanel, StatusPanel } from './user-admin-panels';
import { UserStatusBadges } from './user-status';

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

describe('UserStatusBadges', () => {
  it('shows every status that applies', () => {
    render(
      <UserStatusBadges
        user={{ ...USER, isActive: false, isLocked: true, mustChangePassword: true }}
      />,
    );
    for (const text of ['Inactive', 'Locked', 'Password change due']) {
      expect(screen.getByText(text)).toBeTruthy();
    }
  });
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

describe('ContactNumberForm', () => {
  it('saves a trimmed number', async () => {
    const { calls } = mockFetchSequence({ status: 200, body: USER });
    render(<ContactNumberForm current={null} />);
    fireEvent.change(screen.getByLabelText('Contact number'), {
      target: { value: ' +91 98765 43210 ' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Contact number saved.')).toBeTruthy();
    expect(calls[0]).toEqual({
      url: '/api/v1/profile',
      method: 'PATCH',
      body: { contactNumber: '+91 98765 43210' },
    });
  });

  it('sends null to clear the number', async () => {
    const { calls } = mockFetchSequence({ status: 200, body: USER });
    render(<ContactNumberForm current="+91 98765 43210" />);
    fireEvent.change(screen.getByLabelText('Contact number'), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0]?.body).toEqual({ contactNumber: null });
  });

  it('shows an API refusal', async () => {
    mockFetchSequence({ status: 409, body: apiError('NO_EMPLOYEE_RECORD') });
    render(<ContactNumberForm current={null} />);
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect((await screen.findByRole('alert')).textContent).toMatch(/NO_EMPLOYEE_RECORD/);
  });
});
