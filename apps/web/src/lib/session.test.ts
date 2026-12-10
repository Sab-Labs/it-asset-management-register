import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from './api-error';
import { serverGet } from './server-api';
import { loadCurrentUser, requireCurrentUser } from './session';

vi.mock('./server-api', () => ({ serverGet: vi.fn() }));
vi.mock('next/navigation', () => ({
  redirect: (path: string) => {
    throw new Error(`NEXT_REDIRECT ${path}`);
  },
}));

const getMock = vi.mocked(serverGet);
const user = { id: 'u1', email: 'someone@example.test' };

beforeEach(() => {
  getMock.mockReset();
});

describe('loadCurrentUser', () => {
  it('reads the signed-in user from /auth/me', async () => {
    getMock.mockResolvedValue({ ok: true, data: user });

    await expect(loadCurrentUser()).resolves.toEqual({ ok: true, data: user });
    expect(getMock).toHaveBeenCalledWith('/auth/me');
  });
});

describe('requireCurrentUser', () => {
  it('returns the signed-in user', async () => {
    getMock.mockResolvedValue({ ok: true, data: user });

    await expect(requireCurrentUser()).resolves.toEqual(user);
  });

  it('sends a caller without a session to sign-in', async () => {
    getMock.mockResolvedValue({ ok: false, error: new ApiError(401, undefined) });

    await expect(requireCurrentUser()).rejects.toThrow('NEXT_REDIRECT /login');
  });
});
