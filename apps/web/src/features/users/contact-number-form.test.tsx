import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { User } from '@/lib/api-types';
import { apiError, mockFetchSequence } from '@/testing/fetch-mock';
import { ContactNumberForm } from './contact-number-form';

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
