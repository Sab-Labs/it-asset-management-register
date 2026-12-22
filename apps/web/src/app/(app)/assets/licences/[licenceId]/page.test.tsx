import { cleanup, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SoftwareLicense } from '@/lib/api-types';
import { apiError } from '@/testing/fetch-mock';
import { licence, LICENCE_ID, seat } from '@/testing/licences';
import {
  mockApi,
  pageExit,
  pageOf,
  params,
  renderPage,
  reply,
  userWith,
} from '@/testing/page-harness';
import LicencePage from './page';

vi.mock('next/navigation', async () => (await import('@/testing/page-harness')).navigation);
vi.mock('next/headers', async () => (await import('@/testing/page-harness')).headers);
vi.mock('next/link', async () => (await import('@/testing/page-harness')).link);

afterEach(() => {
  cleanup();
});

const PATH = `/software-licenses/${LICENCE_ID}`;
const MANAGER = ['licenses.read', 'licenses.manage'];

function open(
  permissions: readonly string[],
  changes: Partial<SoftwareLicense> = {},
): { page: () => Promise<void>; paths: string[] } {
  const { paths } = mockApi({
    '/auth/me': userWith(permissions),
    [PATH]: { ...licence, ...changes },
    [`${PATH}/seats?status=current&page=1&pageSize=20`]: pageOf([seat]),
    [`${PATH}/seats?status=past&page=1&pageSize=20`]: pageOf([
      {
        ...seat,
        id: 's-2',
        employee: { ...seat.employee, id: 'e-3', fullName: 'Former Person' },
        releasedAt: '2026-12-10T10:00:00.000Z',
      },
    ]),
    '/settings': { currency: 'INR' },
    '/employees': pageOf([]),
  });
  return {
    paths,
    page: () =>
      renderPage(
        LicencePage({ params: params({ licenceId: LICENCE_ID }), searchParams: params({}) }),
      ),
  };
}

describe('software licence page', () => {
  it('shows the details, who holds a seat and who held one', async () => {
    await open(['licenses.read']).page();

    for (const text of ['Contoso', 'Synthetic Reseller', '8 of 10 in use', 'INV-77']) {
      expect(screen.getByText(text)).toBeTruthy();
    }
    expect(screen.getByText('Synthetic vault entry 7')).toBeTruthy();
    expect(screen.getByText(/12,000\.00/)).toBeTruthy();
    const current = within(screen.getByRole('table', { name: 'Current holders' }));
    expect(current.getByText('Holder Person (E-2)')).toBeTruthy();
    const past = within(screen.getByRole('table', { name: 'Past holders' }));
    expect(past.getByText('Former Person (E-2)')).toBeTruthy();
  });

  it('keeps every change away from a reader, and does not load the employee list', async () => {
    const { page, paths } = open(['licenses.read']);
    await page();

    expect(screen.queryByRole('form')).toBeNull();
    expect(screen.queryByRole('button', { name: /release|close|assign/i })).toBeNull();
    expect(paths.some((path) => path.startsWith('/employees'))).toBe(false);
  });

  it('offers a manager edit, close, assign and release', async () => {
    await open(MANAGER).page();

    expect(screen.getByRole('form', { name: 'Edit licence', hidden: true })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Close licence' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Release' })).toBeTruthy();
    expect(screen.getByText(/no active employees/i)).toBeTruthy();
  });

  it.each([
    [{ isClosed: true, state: 'closed' as const }, /closed\. Reopen it/],
    [{ state: 'expired' as const }, /expired\. Change the expiry date/],
    [{ usedSeats: 10 }, /Every seat is in use/],
  ])('says why no seat can be assigned: %o', async (changes, reason) => {
    await open(MANAGER, changes).page();

    expect(screen.getByText(reason)).toBeTruthy();
    expect(screen.queryByText(/no active employees/i)).toBeNull();
  });

  it('leads back to the holders when the page asked for is past the end', async () => {
    mockApi({
      '/auth/me': userWith(['licenses.read']),
      [PATH]: { ...licence, totalSeats: 30, usedSeats: 20 },
      [`${PATH}/seats?status=current&page=2&pageSize=20`]: {
        ...pageOf([]),
        page: 2,
        totalItems: 20,
        totalPages: 1,
      },
      [`${PATH}/seats?status=past&page=1&pageSize=20`]: pageOf([]),
      '/settings': { currency: 'INR' },
    });
    await renderPage(
      LicencePage({
        params: params({ licenceId: LICENCE_ID }),
        searchParams: params({ page: '2' }),
      }),
    );

    expect(screen.queryByText('Nobody holds a seat.')).toBeNull();
    expect(screen.getByRole('link', { name: 'Go to the last page' }).getAttribute('href')).toBe(
      `/assets/licences/${LICENCE_ID}?page=1&pastPage=1`,
    );
  });

  it('shows not found for an unknown licence', async () => {
    mockApi({ '/auth/me': userWith(MANAGER), [PATH]: reply(404, apiError('NOT_FOUND')) });

    await expect(
      pageExit(
        LicencePage({ params: params({ licenceId: LICENCE_ID }), searchParams: params({}) }),
      ),
    ).resolves.toBe('notFound');
  });
});
