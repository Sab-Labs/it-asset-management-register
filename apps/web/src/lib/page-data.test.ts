import { describe, expect, it, vi } from 'vitest';
import { ApiError } from './api-error';
import { pageData } from './page-data';

vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('NEXT_NOT_FOUND');
  },
  redirect: (path: string) => {
    throw new Error(`NEXT_REDIRECT ${path}`);
  },
}));

function failure(status: number) {
  return { ok: false as const, error: new ApiError(status, undefined) };
}

describe('pageData', () => {
  it('returns the data of a successful read', () => {
    expect(pageData({ ok: true, data: { id: 'd1' } })).toEqual({ id: 'd1' });
  });

  it.each([404, 400])('shows the not-found page for %i', (status) => {
    expect(() => pageData(failure(status))).toThrow('NEXT_NOT_FOUND');
  });

  it('sends a lost session to sign-in', () => {
    expect(() => pageData(failure(401))).toThrow('NEXT_REDIRECT /login');
  });

  it('returns null for a refused permission so the page can say so', () => {
    expect(pageData(failure(403))).toBeNull();
  });

  it.each([409, 500, 503])('throws %i to the error boundary', (status) => {
    const result = failure(status);
    expect(() => pageData(result)).toThrow(result.error);
  });
});
