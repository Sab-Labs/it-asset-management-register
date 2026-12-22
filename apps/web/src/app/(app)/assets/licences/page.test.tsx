import { cleanup, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiError } from '@/testing/fetch-mock';
import { licence, LICENCE_ID } from '@/testing/licences';
import { mockApi, pageOf, params, renderPage, reply, userWith } from '@/testing/page-harness';
import NewLicencePage from './new/page';
import LicencesPage from './page';

vi.mock('next/navigation', async () => (await import('@/testing/page-harness')).navigation);
vi.mock('next/headers', async () => (await import('@/testing/page-harness')).headers);
vi.mock('next/link', async () => (await import('@/testing/page-harness')).link);

afterEach(() => {
  cleanup();
});

describe('software licences section', () => {
  it('lists licences with seats, expiry and state, beside the IT assets section', async () => {
    mockApi({
      '/auth/me': userWith(['assets.read', 'licenses.read', 'licenses.manage']),
      '/software-licenses': pageOf([
        licence,
        { ...licence, id: 'l-2', name: 'Drawing Tool', type: 'perpetual', expiryDate: null },
      ]),
    });

    await renderPage(LicencesPage({ searchParams: params({}) }));

    const sections = within(screen.getByRole('navigation', { name: 'Asset register sections' }));
    expect(sections.getByRole('link', { name: 'IT assets' }).getAttribute('href')).toBe('/assets');
    expect(
      sections.getByRole('link', { name: 'Software licences' }).getAttribute('aria-current'),
    ).toBe('page');
    const [, first, second] = screen.getAllByRole('row').map((row) => within(row));
    expect(first?.getByRole('link', { name: 'Office Suite' }).getAttribute('href')).toBe(
      `/assets/licences/${LICENCE_ID}`,
    );
    for (const text of ['Contoso', 'Subscription', '8 / 10', '31 Dec 2027', 'Active']) {
      expect(first?.getByText(text)).toBeTruthy();
    }
    expect(second?.getByText('Perpetual')).toBeTruthy();
    expect(second?.getByText('—')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Add licence' }).getAttribute('href')).toBe(
      '/assets/licences/new',
    );
  });

  it('keeps the filters in the request and the page links', async () => {
    const api = mockApi({
      '/auth/me': userWith(['licenses.read']),
      '/software-licenses': { ...pageOf([licence]), totalItems: 21, totalPages: 2 },
    });

    await renderPage(
      LicencesPage({ searchParams: params({ search: 'office', state: 'expiring' }) }),
    );

    expect(api.paths).toContain(
      '/software-licenses?search=office&state=expiring&page=1&pageSize=20',
    );
    expect(screen.getByRole('link', { name: 'Next' }).getAttribute('href')).toBe(
      '/assets/licences?search=office&state=expiring&page=2',
    );
    expect(screen.queryByRole('link', { name: 'Add licence' })).toBeNull();
  });

  it('says when nothing is registered, and when access is denied', async () => {
    mockApi({ '/auth/me': userWith(['licenses.read']), '/software-licenses': pageOf([]) });
    await renderPage(LicencesPage({ searchParams: params({}) }));
    expect(screen.getByText('No software licences')).toBeTruthy();
    cleanup();

    mockApi({
      '/auth/me': userWith(['assets.read.department']),
      '/software-licenses': reply(403, apiError('FORBIDDEN')),
    });
    await renderPage(LicencesPage({ searchParams: params({}) }));
    expect(screen.getByText(/do not have access/i)).toBeTruthy();
  });

  it('shows the add form only to people who manage licences', async () => {
    mockApi({ '/auth/me': userWith(['licenses.read']) });
    await renderPage(NewLicencePage());
    expect(screen.queryByRole('form')).toBeNull();
    cleanup();

    mockApi({ '/auth/me': userWith(['licenses.manage']) });
    await renderPage(NewLicencePage());
    expect(screen.getByRole('form', { name: 'Add licence' })).toBeTruthy();
  });
});
