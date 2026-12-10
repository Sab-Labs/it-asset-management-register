import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LoginForm } from './login-form';

const router = { replace: vi.fn(), refresh: vi.fn() };

vi.mock('next/navigation', () => ({
  useRouter: () => router,
  usePathname: () => '/login',
}));

function respondWith(status: number, body: unknown): void {
  vi.stubGlobal(
    'fetch',
    vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify(body), { status })),
  );
}

function submit(email: string, password: string): void {
  fireEvent.change(screen.getByLabelText('Email'), { target: { value: email } });
  fireEvent.change(screen.getByLabelText('Password'), { target: { value: password } });
  fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
}

const user = (mustChangePassword: boolean) => ({
  id: 'u1',
  email: 'person@example.test',
  mustChangePassword,
  roles: [],
  permissions: [],
  employee: null,
});

beforeEach(() => {
  router.replace.mockReset();
  router.refresh.mockReset();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('LoginForm', () => {
  it('labels both fields', () => {
    render(<LoginForm returnTo="/" />);
    expect(screen.getByLabelText('Email')).toHaveProperty('type', 'email');
    expect(screen.getByLabelText('Password')).toHaveProperty('type', 'password');
  });

  it('goes to the return path after signing in', async () => {
    respondWith(200, user(false));
    render(<LoginForm returnTo="/users" />);
    submit('person@example.test', 'synthetic-Pass-01');
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/users'));
  });

  it('goes to the password change when one is required', async () => {
    respondWith(200, user(true));
    render(<LoginForm returnTo="/users" />);
    submit('person@example.test', 'synthetic-Pass-01');
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/change-password'));
  });

  it('shows the generic message when sign-in is refused, and stays on the page', async () => {
    respondWith(401, { code: 'INVALID_CREDENTIALS', message: 'raw', traceId: 't' });
    render(<LoginForm returnTo="/" />);
    submit('person@example.test', 'wrong-password-01');
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toMatch(/email or password is incorrect/i);
    expect(router.replace).not.toHaveBeenCalled();
  });
});
