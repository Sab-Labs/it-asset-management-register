import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { OrganizationSettings } from '@/lib/api-types';
import { apiError, mockFetchSequence } from '@/testing/fetch-mock';
import { settingOptions } from './setting-options';
import { SettingsForm } from './settings-form';

const router = { replace: vi.fn(), refresh: vi.fn(), push: vi.fn() };

vi.mock('next/navigation', () => ({
  useRouter: () => router,
  usePathname: () => '/settings',
}));

const SETTINGS: OrganizationSettings = {
  name: 'My Organization',
  currency: 'USD',
  timeZone: 'UTC',
  assetTagPrefix: 'AST',
  allocationApprovalEnabled: false,
  warrantyReminderDays: [90, 60, 30, 0],
  updatedAt: '2026-12-10T08:00:00.000Z',
};

/** The form as the settings page gives it: with the options the server listed. */
function form(settings: OrganizationSettings = SETTINGS) {
  return <SettingsForm settings={settings} options={settingOptions(settings)} />;
}

beforeEach(() => {
  router.refresh.mockReset();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function input(label: string): HTMLInputElement | HTMLSelectElement {
  const element = screen.getByLabelText(label);
  if (!(element instanceof HTMLInputElement) && !(element instanceof HTMLSelectElement)) {
    throw new Error(`${label} is not a form control`);
  }
  return element;
}

function save(): void {
  fireEvent.click(screen.getByRole('button', { name: 'Save settings' }));
}

describe('SettingsForm', () => {
  it('shows the current values in labelled controls', () => {
    render(form());

    expect(input('Organization name').value).toBe('My Organization');
    expect(input('Currency')).toBeInstanceOf(HTMLSelectElement);
    expect(input('Currency').value).toBe('USD');
    expect(input('Time zone')).toBeInstanceOf(HTMLSelectElement);
    expect(input('Time zone').value).toBe('UTC');
    expect(input('Asset tag prefix').value).toBe('AST');
    expect(screen.getByRole('checkbox', { name: /Require approval/ })).toHaveProperty(
      'checked',
      false,
    );
    expect(input('Warranty reminder days').value).toBe('90, 60, 30, 0');
  });

  it('offers a stored time zone even when the browser lists it under another name', () => {
    render(form({ ...SETTINGS, timeZone: 'Asia/Kolkata' }));

    expect(input('Time zone').value).toBe('Asia/Kolkata');
  });

  it('sends exactly the editable fields with the copy it was given', async () => {
    const { calls } = mockFetchSequence({ status: 200, body: SETTINGS });
    render(form());

    fireEvent.change(input('Organization name'), { target: { value: '  Synthetic Co ' } });
    fireEvent.change(input('Currency'), { target: { value: 'INR' } });
    fireEvent.change(input('Time zone'), { target: { value: 'Asia/Calcutta' } });
    fireEvent.change(input('Asset tag prefix'), { target: { value: 'sc' } });
    fireEvent.click(screen.getByRole('checkbox', { name: /Require approval/ }));
    fireEvent.change(input('Warranty reminder days'), { target: { value: '60, 30' } });
    save();

    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0]).toEqual({
      url: '/api/v1/settings',
      method: 'PATCH',
      body: {
        name: 'Synthetic Co',
        currency: 'INR',
        timeZone: 'Asia/Calcutta',
        assetTagPrefix: 'SC',
        allocationApprovalEnabled: true,
        warrantyReminderDays: [60, 30],
        expectedUpdatedAt: '2026-12-10T08:00:00.000Z',
      },
    });
  });

  it('confirms a save and refreshes the page data', async () => {
    mockFetchSequence({ status: 200, body: SETTINGS });
    render(form());

    save();

    expect(await screen.findByText('Settings saved.')).toBeTruthy();
    expect(router.refresh).toHaveBeenCalledTimes(1);
  });

  it.each(['90, abc', '400', ''])(
    'refuses reminder days %p without calling the API',
    async (value) => {
      const { calls } = mockFetchSequence({ status: 200, body: SETTINGS });
      render(form());

      fireEvent.change(input('Warranty reminder days'), { target: { value } });
      save();

      expect(
        await screen.findByText(
          'Enter 1 to 6 different whole numbers from 0 to 365, separated by commas.',
        ),
      ).toBeTruthy();
      expect(calls).toHaveLength(0);
    },
  );

  it('shows validation details from the API', async () => {
    mockFetchSequence({
      status: 400,
      body: { ...apiError('VALIDATION_FAILED'), details: ['name must be shorter'] },
    });
    render(form());

    save();

    expect((await screen.findByRole('alert')).textContent).toMatch(/name must be shorter/);
  });

  it('asks the user to reload when someone else saved first', async () => {
    mockFetchSequence({ status: 409, body: apiError('STALE_UPDATE') });
    render(form());

    save();

    expect((await screen.findByRole('alert')).textContent).toMatch(/Reload the page/);
    expect(router.refresh).not.toHaveBeenCalled();
  });

  it('explains a refused permission', async () => {
    mockFetchSequence({ status: 403, body: apiError('FORBIDDEN') });
    render(form());

    save();

    expect((await screen.findByRole('alert')).textContent).toMatch(/do not have permission/);
  });

  it('blocks a second save while the first is in flight', async () => {
    let finish: (response: Response) => void = () => undefined;
    const fetchMock = vi.fn<typeof fetch>(
      () =>
        new Promise<Response>((resolve) => {
          finish = resolve;
        }),
    );
    vi.stubGlobal('fetch', fetchMock);
    render(form());

    save();
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Save settings' })).toHaveProperty(
        'disabled',
        true,
      ),
    );
    save();
    expect(fetchMock).toHaveBeenCalledTimes(1);

    finish(new Response(JSON.stringify(SETTINGS), { status: 200 }));
    expect(await screen.findByText('Settings saved.')).toBeTruthy();
  });

  it('keeps the options the server listed when the browser knows fewer', () => {
    const page = form();
    const container = document.createElement('div');
    container.innerHTML = renderToString(page);
    document.body.append(container);
    const listed = container.querySelectorAll('option').length;
    vi.spyOn(Intl, 'supportedValuesOf').mockReturnValue(['EUR']);
    const onRecoverableError = vi.fn();

    render(page, { container, hydrate: true, onRecoverableError });

    expect(onRecoverableError).not.toHaveBeenCalled();
    expect(container.querySelectorAll('option')).toHaveLength(listed);
    container.remove();
  });
});
