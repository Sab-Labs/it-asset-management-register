import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { apiError, mockFetchSequence } from '@/testing/fetch-mock';
import { assetIcon, AssetPicture } from './asset-picture';
import { AssetPhotoUpload } from './asset-photo-upload';

const router = { refresh: vi.fn() };
vi.mock('next/navigation', () => ({ useRouter: () => router }));

beforeEach(() => {
  router.refresh.mockReset();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('assetIcon', () => {
  it.each([
    ['LAPTOP', 'laptop'],
    ['DESKTOP', 'desktop'],
    ['MONITOR', 'monitor'],
    ['PRINTER', 'printer'],
    ['SERVER', 'server'],
    ['NETWORK_SWITCH', 'networkSwitch'],
    ['ROUTER', 'router'],
    ['FIREWALL', 'shield'],
    ['STORAGE_DEVICE', 'drive'],
    ['MOBILE_PHONE', 'phone'],
    ['TABLET', 'tablet'],
    ['UPS', 'battery'],
    ['ACCESSORIES', 'keyboard'],
    ['SOFTWARE_LICENSE', 'scroll'],
    ['OTHER', 'box'],
  ])('draws %s as %s', (code, icon) => {
    expect(assetIcon(code)).toBe(icon);
  });

  it.each(['PROJECTOR', '', 'constructor'])('draws the custom category %j as a box', (code) => {
    expect(assetIcon(code)).toBe('box');
  });
});

describe('AssetPicture', () => {
  const asset = {
    id: 'a-1',
    name: 'Test laptop',
    category: { id: 'c-1', code: 'LAPTOP', name: 'Laptop' },
  };

  it('loads the photo from the view address', () => {
    render(<AssetPicture asset={{ ...asset, photoDocumentId: 'd-1' }} />);

    expect(screen.getByRole('img', { name: 'Photo of Test laptop' }).getAttribute('src')).toContain(
      '/api/v1/assets/a-1/documents/d-1/view',
    );
  });

  it('requests nothing without a photo', () => {
    render(<AssetPicture asset={{ ...asset, photoDocumentId: null }} />);

    expect(screen.queryByRole('img')).toBeNull();
  });
});

describe('AssetPhotoUpload', () => {
  function choose(file: File): void {
    fireEvent.change(screen.getByLabelText('Upload a photo'), { target: { files: [file] } });
    fireEvent.click(screen.getByRole('button', { name: 'Upload photo' }));
  }
  const png = (size = 100) => new File([new Uint8Array(size)], 'Front.png', { type: 'image/png' });

  it('sends the file as an image and refreshes the page', async () => {
    const { calls } = mockFetchSequence({ status: 201, body: { scanStatus: 'clean' } });
    render(<AssetPhotoUpload assetId="a-1" />);

    choose(png());

    expect(await screen.findByText('Photo uploaded.')).toBeTruthy();
    expect(calls[0]).toMatchObject({ method: 'POST', url: '/api/v1/assets/a-1/documents' });
    expect(calls[0]?.form?.get('kind')).toBe('image');
    expect(calls[0]?.form?.get('file')).toBeInstanceOf(File);
    expect(router.refresh).toHaveBeenCalledTimes(1);
  });

  it('says so when the photo has to wait for its malware scan', async () => {
    mockFetchSequence({ status: 201, body: { scanStatus: 'quarantined' } });
    render(<AssetPhotoUpload assetId="a-1" />);

    choose(png());

    expect(await screen.findByText(/appears here once it passes a malware scan/)).toBeTruthy();
  });

  it.each([
    ['no file', undefined, /Choose a photo/],
    ['a PDF', new File(['x'], 'a.pdf', { type: 'application/pdf' }), /PNG or JPEG/],
    ['a photo over 5 MB', png(5 * 1024 * 1024 + 1), /at most 5 MB/],
  ])('refuses %s before sending', async (_case, file, message) => {
    const { calls } = mockFetchSequence({ status: 201 });
    render(<AssetPhotoUpload assetId="a-1" />);

    if (file === undefined) fireEvent.click(screen.getByRole('button', { name: 'Upload photo' }));
    else choose(file);

    expect((await screen.findByRole('alert')).textContent).toMatch(message);
    expect(calls).toHaveLength(0);
  });

  it('explains a refusal by the API, and lets the user try again', async () => {
    mockFetchSequence({ status: 409, body: apiError('TOO_MANY_DOCUMENTS') });
    render(<AssetPhotoUpload assetId="a-1" />);

    choose(png());

    expect(await screen.findByRole('alert')).toBeTruthy();
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Upload photo' }).hasAttribute('disabled')).toBe(
        false,
      ),
    );
    expect(router.refresh).not.toHaveBeenCalled();
  });
});
