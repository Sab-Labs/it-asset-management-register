import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AssetDocument } from '@/lib/api-types';
import { apiError, mockFetchSequence } from '@/testing/fetch-mock';
import { AssetDocuments } from './asset-documents';

const router = { refresh: vi.fn(), push: vi.fn(), replace: vi.fn() };

vi.mock('next/navigation', () => ({
  useRouter: () => router,
  usePathname: () => '/assets/a-1',
}));

function document(changes: Partial<AssetDocument> = {}): AssetDocument {
  return {
    id: 'd-1',
    kind: 'invoice',
    name: 'Invoice.pdf',
    contentType: 'application/pdf',
    sizeBytes: 2048,
    scanStatus: 'clean',
    uploadedBy: 'am@example.test',
    uploadedAt: '2026-12-11T09:00:00.000Z',
    ...changes,
  };
}

function pdf(size = 100): File {
  return new File([new Uint8Array(size)], 'Invoice.pdf', { type: 'application/pdf' });
}

function choose(file: File): void {
  fireEvent.change(screen.getByLabelText('File'), { target: { files: [file] } });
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

describe('AssetDocuments list', () => {
  it('lists documents with a download link for scanned ones only', () => {
    render(
      <AssetDocuments
        assetId="a-1"
        canManage={false}
        documents={[
          document(),
          document({
            id: 'd-2',
            name: 'Photo.png',
            kind: 'image',
            sizeBytes: 3 * 1024 * 1024,
            scanStatus: 'quarantined',
          }),
        ]}
      />,
    );

    const rows = screen.getAllByRole('row');
    expect(within(rows[1] ?? globalThis.document.body).getByText('Invoice.pdf')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Download Invoice.pdf' }).getAttribute('href')).toBe(
      '/api/v1/assets/a-1/documents/d-1/download',
    );
    expect(screen.queryByRole('link', { name: 'Download Photo.png' })).toBeNull();
    expect(screen.getByText('Awaiting scan')).toBeTruthy();
    expect(screen.getByText('2 KB')).toBeTruthy();
    expect(screen.getByText('3.0 MB')).toBeTruthy();
  });

  it('marks a file a rescan found infected, and never offers it for download (H-02)', () => {
    render(
      <AssetDocuments
        assetId="a-1"
        canManage={false}
        documents={[document({ id: 'd-3', name: 'Bad.pdf', scanStatus: 'infected' })]}
      />,
    );

    expect(screen.getByText('Malware found')).toBeTruthy();
    expect(screen.queryByText('Awaiting scan')).toBeNull();
    expect(screen.queryByRole('link', { name: 'Download Bad.pdf' })).toBeNull();
  });

  it('says so when there are no documents', () => {
    render(<AssetDocuments assetId="a-1" canManage={false} documents={[]} />);

    expect(screen.getByText('No documents')).toBeTruthy();
  });

  it('offers no upload or remove without assets.manage', () => {
    render(<AssetDocuments assetId="a-1" canManage={false} documents={[document()]} />);

    expect(screen.queryByLabelText('File')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Remove' })).toBeNull();
  });
});

describe('AssetDocuments upload', () => {
  it('sends the file and kind as a form, then refreshes', async () => {
    const { calls } = mockFetchSequence({ status: 201, body: document() });
    render(<AssetDocuments assetId="a-1" canManage documents={[]} />);

    choose(pdf());
    fireEvent.change(screen.getByLabelText('Kind'), { target: { value: 'document' } });
    fireEvent.click(screen.getByRole('button', { name: 'Upload' }));

    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0]?.url).toBe('/api/v1/assets/a-1/documents');
    expect(calls[0]?.method).toBe('POST');
    expect(calls[0]?.form?.get('kind')).toBe('document');
    expect(calls[0]?.form?.get('file')).toBeInstanceOf(File);
    await waitFor(() => expect(router.refresh).toHaveBeenCalled());
    expect(screen.getByRole('status').textContent).toMatch(/once it has been scanned/);
  });

  it('asks for a file before sending', async () => {
    const { calls } = mockFetchSequence({ status: 201, body: document() });
    render(<AssetDocuments assetId="a-1" canManage documents={[]} />);

    fireEvent.click(screen.getByRole('button', { name: 'Upload' }));

    expect((await screen.findByRole('alert')).textContent).toMatch(/Choose a file/);
    expect(calls).toHaveLength(0);
  });

  it('refuses a file over 10 MB before sending', async () => {
    const { calls } = mockFetchSequence({ status: 201, body: document() });
    render(<AssetDocuments assetId="a-1" canManage documents={[]} />);

    choose(pdf(10 * 1024 * 1024 + 1));
    fireEvent.click(screen.getByRole('button', { name: 'Upload' }));

    expect((await screen.findByRole('alert')).textContent).toMatch(/at most 10 MB/);
    expect(calls).toHaveLength(0);
  });

  it.each([
    [400, 'UNSUPPORTED_FILE', /PDF, PNG or JPEG/],
    [409, 'TOO_MANY_DOCUMENTS', /50 documents/],
    [413, 'PAYLOAD_TOO_LARGE', /too large/i],
    [422, 'FILE_REJECTED', /malware/],
  ])('explains a %i %s', async (status, code, text) => {
    mockFetchSequence({ status, body: apiError(code) });
    render(<AssetDocuments assetId="a-1" canManage documents={[]} />);

    choose(pdf());
    fireEvent.click(screen.getByRole('button', { name: 'Upload' }));

    expect((await screen.findByRole('alert')).textContent).toMatch(text);
    expect(router.refresh).not.toHaveBeenCalled();
  });
});

describe('AssetDocuments remove', () => {
  it('asks for confirmation, sends DELETE and refreshes', async () => {
    const { calls } = mockFetchSequence({ status: 204 });
    render(<AssetDocuments assetId="a-1" canManage documents={[document()]} />);

    fireEvent.click(screen.getByRole('button', { name: 'Remove' }));
    const dialog = screen.getByRole('dialog', { hidden: true });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Remove document', hidden: true }));

    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0]).toMatchObject({
      url: '/api/v1/assets/a-1/documents/d-1',
      method: 'DELETE',
    });
    await waitFor(() => expect(router.refresh).toHaveBeenCalled());
  });
});

describe('AssetDocuments on a maintenance ticket (MNR-F06)', () => {
  const BASE = '/maintenance-requests/m-1/documents';

  it('uploads a service report to the ticket and downloads from it, without removing', async () => {
    const { calls } = mockFetchSequence({ status: 201, body: document() });
    render(
      <AssetDocuments
        assetId="a-1"
        canManage={false}
        canUpload
        basePath={BASE}
        uploadKinds={['service_report', 'invoice']}
        documents={[document({ kind: 'service_report', name: 'Report.pdf' })]}
      />,
    );

    const table = within(screen.getByRole('table', { name: 'Documents' }));
    expect(table.getByText('Service report')).toBeTruthy();
    expect(table.getByRole('link', { name: 'Download Report.pdf' }).getAttribute('href')).toBe(
      `/api/v1${BASE}/d-1/download`,
    );
    expect(table.queryByRole('button', { name: /Remove/ })).toBeNull();
    const kinds = Array.from(screen.getAllByRole('option')).map((option) => option.textContent);
    expect(kinds).toEqual(['Service report', 'Invoice']);

    choose(pdf());
    fireEvent.click(screen.getByRole('button', { name: 'Upload' }));

    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0]?.url).toBe(`/api/v1${BASE}`);
    expect(calls[0]?.form?.get('kind')).toBe('service_report');
  });
});

describe('AssetDocuments images (DOC-6)', () => {
  const image = (changes: Partial<AssetDocument> = {}) =>
    document({ kind: 'image', name: 'Front.png', contentType: 'image/png', ...changes });

  it('shows clean images as pictures from the view address', () => {
    render(
      <AssetDocuments
        assetId="a-1"
        canManage={false}
        documents={[image({ id: 'i-1' }), document({ id: 'd-1' })]}
      />,
    );

    const gallery = screen.getByRole('list', { name: 'Asset images' });
    expect(within(gallery).getAllByRole('listitem')).toHaveLength(1);
    expect(within(gallery).getByRole('img', { name: 'Front.png' }).getAttribute('src')).toBe(
      '/api/v1/assets/a-1/documents/i-1/view',
    );
  });

  it('shows no picture of an image awaiting its scan or found infected, and says so', () => {
    render(
      <AssetDocuments
        assetId="a-1"
        canManage={false}
        documents={[
          image({ id: 'i-1', scanStatus: 'quarantined' }),
          image({ id: 'i-2', scanStatus: 'quarantined' }),
          image({ id: 'i-3', scanStatus: 'infected' }),
        ]}
      />,
    );

    expect(screen.queryByRole('list', { name: 'Asset images' })).toBeNull();
    expect(screen.getByText('2 images are waiting for their malware scan.')).toBeTruthy();
  });

  it('says one image is waiting, in the singular', () => {
    render(
      <AssetDocuments
        assetId="a-1"
        canManage={false}
        documents={[image({ id: 'i-1' }), image({ id: 'i-2', scanStatus: 'quarantined' })]}
      />,
    );

    expect(screen.getAllByRole('listitem')).toHaveLength(1);
    expect(screen.getByText('1 image is waiting for its malware scan.')).toBeTruthy();
  });

  it('shows no gallery without images', () => {
    render(<AssetDocuments assetId="a-1" canManage={false} documents={[document()]} />);

    expect(screen.queryByRole('list', { name: 'Asset images' })).toBeNull();
    expect(screen.queryByText(/waiting for (its|their) malware scan/)).toBeNull();
  });

  it("shows no gallery for a maintenance ticket's documents", () => {
    render(
      <AssetDocuments
        assetId="a-1"
        basePath="/maintenance-requests/m-1/documents"
        canManage={false}
        documents={[image({ id: 'i-1' })]}
      />,
    );

    expect(screen.queryByRole('list', { name: 'Asset images' })).toBeNull();
  });
});
