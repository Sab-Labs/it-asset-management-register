import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { User } from '@/lib/api-types';
import { UserStatusBadges } from './user-status';

const router = { replace: vi.fn(), refresh: vi.fn(), push: vi.fn() };

vi.mock('next/navigation', () => ({
  useRouter: () => router,
  usePathname: () => '/users',
}));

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

describe('UserStatusBadges for a user in good standing', () => {
  it('shows only Active', () => {
    render(<UserStatusBadges user={USER} />);

    expect(screen.getByText('Active')).toBeTruthy();
    for (const text of ['Inactive', 'Locked', 'Password change due']) {
      expect(screen.queryByText(text)).toBeNull();
    }
  });
});
