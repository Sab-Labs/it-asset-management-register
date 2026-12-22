import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { OrganizationLogo } from '@/lib/api-types';
import { apiError, mockFetchSequence } from '@/testing/fetch-mock';
import { LogoSettings, MAX_LOGO_BYTES } from './logo-settings';

const router = { refresh: vi.fn(), push: vi.fn(), replace: vi.fn() };

vi.mock('next/navigation', () => ({
  useRouter: () => router,
  usePathname: () => '/settings',
}));

const LOGO: OrganizationLogo = {
  url: '/api/v1/settings/logo?v=0123456789abcdef',
  contentType: 'image/png',
  sizeBytes: 20 * 1024,
  uploadedAt: '2026-12-17T09:00:00.000Z',
};

function image(size = 100, type = 'image/png', name = 'logo.png'): File {
  return new File([new Uint8Array(size)], name, { type });
}

function choose(file: File): void {
  fireEvent.change(screen.getByLabelText('Logo file'), { target: { files: [file] } });
}

beforeAll(() => {
  HTMLDialogElement.prototype.showModal ??= function showModal(this: HTMLDialogElement) {
    this.open = true;
  };
  HTMLDialogElement.prototype.close ??= function close(this: HTMLDialogElement) {
    this.open = false;
  };
});

beforeEach(() => {
  router.refresh.mockReset();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('LogoSettings with no logo', () => {
  it('says the default mark is shown and offers an upload, not a removal', () => {
    render(<LogoSettings logo={null} />);

    expect(screen.getByText(/default mark is shown/)).toBeTruthy();
    expect(screen.queryByTestId('organization-logo')).toBeNull();
    expect(screen.getByRole('button', { name: 'Upload logo' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Remove logo' })).toBeNull();
  });

  it('states the type, size and pixel limits next to the file picker', () => {
    render(<LogoSettings logo={null} />);

    expect(
      screen.getByText('PNG or JPEG, up to 512 KB, 16 to 2048 pixels on each side.'),
    ).toBeTruthy();
  });

  it('sends the file alone with PUT, then refreshes', async () => {
    const { calls } = mockFetchSequence({ status: 200, body: LOGO });
    render(<LogoSettings logo={null} />);

    choose(image());
    fireEvent.click(screen.getByRole('button', { name: 'Upload logo' }));

    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0]).toMatchObject({ url: '/api/v1/settings/logo', method: 'PUT' });
    expect(calls[0]?.form?.get('file')).toBeInstanceOf(File);
    expect([...(calls[0]?.form?.keys() ?? [])]).toEqual(['file']);
    await waitFor(() => expect(router.refresh).toHaveBeenCalled());
    expect(screen.getByRole('status').textContent).toMatch(/Logo saved/);
  });

  it('accepts a JPEG of exactly 512 KB', async () => {
    const { calls } = mockFetchSequence({ status: 200, body: LOGO });
    render(<LogoSettings logo={null} />);

    choose(image(MAX_LOGO_BYTES, 'image/jpeg', 'logo.jpg'));
    fireEvent.click(screen.getByRole('button', { name: 'Upload logo' }));

    await waitFor(() => expect(calls).toHaveLength(1));
  });

  it.each([
    ['no file', undefined, /Choose a PNG or JPEG/],
    ['an SVG', image(100, 'image/svg+xml', 'logo.svg'), /must be a PNG or JPEG/],
    ['a file over 512 KB', image(MAX_LOGO_BYTES + 1), /at most 512 KB/],
  ])('refuses %s before sending', async (_label, file, text) => {
    const { calls } = mockFetchSequence({ status: 200, body: LOGO });
    render(<LogoSettings logo={null} />);

    if (file !== undefined) choose(file);
    fireEvent.click(screen.getByRole('button', { name: 'Upload logo' }));

    expect((await screen.findByRole('alert')).textContent).toMatch(text);
    expect(calls).toHaveLength(0);
  });

  it.each([
    [400, 'UNSUPPORTED_FILE', /PNG or JPEG file of at most 512 KB, 16 to 2048 pixels on each side/],
    [403, 'FORBIDDEN', /permission/i],
    [413, 'PAYLOAD_TOO_LARGE', /at most 512 KB/],
    [422, 'FILE_REJECTED', /malware/],
    [503, 'SCAN_UNAVAILABLE', /scan is unavailable/],
  ])('explains a %i %s and does not refresh', async (status, code, text) => {
    mockFetchSequence({ status, body: apiError(code) });
    render(<LogoSettings logo={null} />);

    choose(image());
    fireEvent.click(screen.getByRole('button', { name: 'Upload logo' }));

    expect((await screen.findByRole('alert')).textContent).toMatch(text);
    expect(router.refresh).not.toHaveBeenCalled();
  });
});

describe('LogoSettings with a logo', () => {
  it('shows the current logo and offers to replace or remove it', () => {
    render(<LogoSettings logo={LOGO} />);

    const preview = screen.getByTestId('organization-logo');
    expect(preview.querySelector('img')?.getAttribute('src')).toBe(LOGO.url);
    expect(screen.getByText('Current logo: PNG, 20 KB.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Replace logo' })).toBeTruthy();
  });

  it('asks for confirmation, sends DELETE and refreshes', async () => {
    const { calls } = mockFetchSequence({ status: 204 });
    render(<LogoSettings logo={LOGO} />);

    fireEvent.click(screen.getByRole('button', { name: 'Remove logo' }));
    const dialog = screen.getByRole('dialog', { hidden: true });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Remove logo', hidden: true }));

    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0]).toMatchObject({ url: '/api/v1/settings/logo', method: 'DELETE' });
    await waitFor(() => expect(router.refresh).toHaveBeenCalled());
  });

  it('explains a failed removal', async () => {
    mockFetchSequence({ status: 404, body: apiError('NOT_FOUND') });
    render(<LogoSettings logo={{ ...LOGO, contentType: 'image/jpeg' }} />);
    expect(screen.getByText('Current logo: JPEG, 20 KB.')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Remove logo' }));
    const dialog = screen.getByRole('dialog', { hidden: true });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Remove logo', hidden: true }));

    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(router.refresh).not.toHaveBeenCalled();
  });
});
