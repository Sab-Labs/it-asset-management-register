import { cleanup, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { OrganizationSettings } from '@/lib/api-types';
import { apiError } from '@/testing/fetch-mock';
import { mockApi, renderPage, reply, userWith } from '@/testing/page-harness';
import SettingsPage from './page';

vi.mock('next/navigation', async () => (await import('@/testing/page-harness')).navigation);
vi.mock('next/headers', async () => (await import('@/testing/page-harness')).headers);
vi.mock('next/link', async () => (await import('@/testing/page-harness')).link);

afterEach(() => {
  cleanup();
});

const settings: OrganizationSettings = {
  name: 'Example Organization',
  currency: 'USD',
  timeZone: 'UTC',
  assetTagPrefix: 'IT',
  allocationApprovalEnabled: true,
  warrantyReminderDays: [30, 7],
  updatedAt: '2026-12-01T10:00:00.000Z',
};

describe('settings page', () => {
  it('shows the edit form to an administrator', async () => {
    mockApi({ '/auth/me': userWith(['admin.settings.manage']), '/settings': settings });

    await renderPage(SettingsPage());

    expect(screen.getByRole('heading', { name: 'Organization settings' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Save settings' })).toBeTruthy();
  });

  it('shows the values read-only to anyone else', async () => {
    mockApi({ '/auth/me': userWith(['settings.read']), '/settings': settings });

    await renderPage(SettingsPage());

    expect(screen.getByText('Example Organization')).toBeTruthy();
    expect(screen.getByText('Required')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Save settings' })).toBeNull();
  });

  it('says access is denied on a 403', async () => {
    mockApi({ '/auth/me': userWith([]), '/settings': reply(403, apiError('FORBIDDEN')) });

    await renderPage(SettingsPage());

    expect(screen.getByText('You do not have access to this page')).toBeTruthy();
  });
});
