import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Asset, AssetCategory } from '@/lib/api-types';
import { apiError, mockFetchSequence } from '@/testing/fetch-mock';
import { AssetForm } from './asset-form';

const router = { replace: vi.fn(), refresh: vi.fn(), push: vi.fn() };

vi.mock('next/navigation', () => ({
  useRouter: () => router,
  usePathname: () => '/assets/new',
}));

function category(id: string, name: string, fields: AssetCategory['customFieldDefinitions'] = []) {
  const value: AssetCategory = {
    id,
    code: name.toUpperCase(),
    name,
    description: null,
    customFieldDefinitions: fields,
    defaultUsefulLifeYears: null,
    defaultResidualPercent: null,
    isSystem: true,
    isActive: true,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
  };
  return value;
}

const LAPTOP = category('c-laptop', 'Laptop', [
  { key: 'ramGb', label: 'RAM (GB)', type: 'number', required: true },
  { key: 'os', label: 'Operating system', type: 'text', required: false },
  { key: 'leasedUntil', label: 'Leased until', type: 'date', required: false },
  { key: 'touchscreen', label: 'Touchscreen', type: 'boolean', required: false },
]);
const MONITOR = category('c-monitor', 'Monitor');
const OPTIONS = {
  categories: [LAPTOP, MONITOR],
  locations: [{ value: 'l-1', label: 'Head office' }],
  departments: [{ value: 'd-1', label: 'IT' }],
};

const ASSET: Asset = {
  id: 'a-1',
  assetTag: 'AST-LAPTOP-000001',
  name: 'Synthetic laptop',
  category: { id: 'c-laptop', code: 'LAPTOP', name: 'Laptop' },
  manufacturer: 'Synthetic Corp',
  model: null,
  serialNumber: 'SN-1',
  description: null,
  purchaseDate: '2026-11-30',
  purchaseCost: '1250.00',
  vendor: null,
  invoiceNumber: null,
  warrantyStartDate: null,
  warrantyEndDate: null,
  warrantyProvider: null,
  warrantyReference: null,
  amcDetails: null,
  usefulLifeYears: null,
  residualValue: null,
  location: null,
  department: { id: 'd-1', name: 'IT' },
  condition: 'good',
  status: 'available',
  remarks: null,
  customValues: { ramGb: 16 },
  currentAssignment: null,
  photoDocumentId: null,
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-02T00:00:00.000Z',
};

beforeEach(() => {
  router.push.mockReset();
  router.refresh.mockReset();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function control(label: string): HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement {
  const element = screen.getByLabelText(label);
  if (
    !(element instanceof HTMLInputElement) &&
    !(element instanceof HTMLSelectElement) &&
    !(element instanceof HTMLTextAreaElement)
  ) {
    throw new Error(`${label} is not a form control`);
  }
  return element;
}

function type(label: string, value: string): void {
  fireEvent.change(control(label), { target: { value } });
}

describe('AssetForm (register)', () => {
  it('shows labelled fields and the custom fields of the chosen category', () => {
    render(<AssetForm {...OPTIONS} />);

    for (const label of [
      'Name',
      'Category',
      'Manufacturer',
      'Model',
      'Serial number',
      'Description',
      'Purchase date',
      'Purchase cost',
      'Vendor',
      'Invoice number',
      'Warranty start date',
      'Warranty end date',
      'AMC details',
      'Location',
      'Department',
      'Condition',
      'Remarks',
      'RAM (GB)',
      'Operating system',
      'Leased until',
    ]) {
      expect(control(label)).toBeTruthy();
    }
    expect(control('RAM (GB)')).toHaveProperty('type', 'number');
    expect(control('Leased until')).toHaveProperty('type', 'date');
    expect(screen.getByRole('checkbox', { name: 'Touchscreen' })).toBeTruthy();
  });

  it('swaps the custom fields when the category changes', () => {
    render(<AssetForm {...OPTIONS} />);

    type('Category', 'c-monitor');

    expect(screen.queryByLabelText('RAM (GB)')).toBeNull();
  });

  it('sends exact field names, nulls for empty fields, a string cost and typed custom values', async () => {
    const { calls } = mockFetchSequence({ status: 201, body: ASSET });
    render(<AssetForm {...OPTIONS} />);

    type('Name', '  Synthetic laptop ');
    type('Serial number', 'SN-1');
    type('Purchase cost', '1250.5');
    type('Purchase date', '2026-11-30');
    type('Department', 'd-1');
    type('Condition', 'good');
    type('RAM (GB)', '16');
    type('Leased until', '2028-01-31');
    fireEvent.click(screen.getByRole('checkbox', { name: 'Touchscreen' }));
    fireEvent.click(screen.getByRole('button', { name: 'Register asset' }));

    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0]).toEqual({
      url: '/api/v1/assets',
      method: 'POST',
      body: {
        name: 'Synthetic laptop',
        categoryId: 'c-laptop',
        manufacturer: null,
        model: null,
        serialNumber: 'SN-1',
        description: null,
        purchaseDate: '2026-11-30',
        purchaseCost: '1250.5',
        vendor: null,
        invoiceNumber: null,
        warrantyStartDate: null,
        warrantyEndDate: null,
        warrantyProvider: null,
        warrantyReference: null,
        amcDetails: null,
        locationId: null,
        departmentId: 'd-1',
        condition: 'good',
        remarks: null,
        customValues: { ramGb: 16, leasedUntil: '2028-01-31', touchscreen: true },
      },
    });
    await waitFor(() => expect(router.push).toHaveBeenCalledWith('/assets/a-1'));
  });

  it('sends the warranty provider and reference, trimmed (WAR-F01)', async () => {
    const { calls } = mockFetchSequence({ status: 201, body: ASSET });
    render(<AssetForm {...OPTIONS} />);

    type('Name', 'Synthetic monitor');
    type('Category', 'c-monitor');
    type('Warranty provider', ' Synthetic Warranty Ltd ');
    type('Warranty reference', 'W-123');
    fireEvent.click(screen.getByRole('button', { name: 'Register asset' }));

    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0]?.body).toMatchObject({
      warrantyProvider: 'Synthetic Warranty Ltd',
      warrantyReference: 'W-123',
    });
  });

  it.each(['12.345', '-5', 'abc'])('refuses the cost %p without calling the API', async (cost) => {
    const { calls } = mockFetchSequence({ status: 201, body: ASSET });
    render(<AssetForm {...OPTIONS} />);

    type('Name', 'Synthetic laptop');
    // Monitor has no required extra fields, so only the field under test can block the submit.
    type('Category', 'c-monitor');
    type('Purchase cost', cost);
    fireEvent.click(screen.getByRole('button', { name: 'Register asset' }));

    expect(
      await screen.findByText('Enter an amount such as 1250.00, with at most 2 decimals.'),
    ).toBeTruthy();
    expect(calls).toHaveLength(0);
  });

  it.each([
    [409, 'SERIAL_TAKEN', /serial number/i],
    [400, 'INVALID_CUSTOM_VALUES', /category's extra fields/i],
    [403, 'FORBIDDEN', /do not have permission/],
  ])('explains a %i %s from the API', async (status, code, text) => {
    mockFetchSequence({ status, body: apiError(code) });
    render(<AssetForm {...OPTIONS} />);

    type('Name', 'Synthetic laptop');
    // Monitor has no required extra fields, so only the field under test can block the submit.
    type('Category', 'c-monitor');
    fireEvent.click(screen.getByRole('button', { name: 'Register asset' }));

    expect((await screen.findByRole('alert')).textContent).toMatch(text);
    expect(router.push).not.toHaveBeenCalled();
  });

  it('shows validation details from the API', async () => {
    mockFetchSequence({
      status: 400,
      body: { ...apiError('VALIDATION_FAILED'), details: ['name must be shorter'] },
    });
    render(<AssetForm {...OPTIONS} />);

    type('Name', 'Synthetic laptop');
    // Monitor has no required extra fields, so only the field under test can block the submit.
    type('Category', 'c-monitor');
    fireEvent.click(screen.getByRole('button', { name: 'Register asset' }));

    expect((await screen.findByRole('alert')).textContent).toMatch(/name must be shorter/);
  });

  it('blocks a second submit while the first is in flight', async () => {
    let finish: (response: Response) => void = () => undefined;
    const fetchMock = vi.fn<typeof fetch>(
      () =>
        new Promise<Response>((resolve) => {
          finish = resolve;
        }),
    );
    vi.stubGlobal('fetch', fetchMock);
    render(<AssetForm {...OPTIONS} />);

    type('Name', 'Synthetic laptop');
    // Monitor has no required extra fields, so only the field under test can block the submit.
    type('Category', 'c-monitor');
    fireEvent.click(screen.getByRole('button', { name: 'Register asset' }));
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Register asset' })).toHaveProperty(
        'disabled',
        true,
      ),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Register asset' }));
    expect(fetchMock).toHaveBeenCalledTimes(1);

    finish(new Response(JSON.stringify(ASSET), { status: 201 }));
    await waitFor(() => expect(router.push).toHaveBeenCalledWith('/assets/a-1'));
  });
});

describe('AssetForm (edit)', () => {
  it('has no category control, keeps the values and sends expectedUpdatedAt', async () => {
    const { calls } = mockFetchSequence({ status: 200, body: ASSET });
    render(<AssetForm {...OPTIONS} asset={ASSET} />);

    expect(screen.queryByLabelText('Category')).toBeNull();
    expect(control('Name').value).toBe('Synthetic laptop');
    expect(control('Purchase cost').value).toBe('1250.00');
    expect(control('RAM (GB)').value).toBe('16');

    type('Name', 'Renamed');
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));

    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0]).toMatchObject({
      url: '/api/v1/assets/a-1',
      method: 'PATCH',
      body: {
        name: 'Renamed',
        purchaseCost: '1250.00',
        departmentId: 'd-1',
        customValues: { ramGb: 16, touchscreen: false },
        expectedUpdatedAt: '2026-12-02T00:00:00.000Z',
      },
    });
    expect(calls[0]?.body).not.toHaveProperty('categoryId');
    expect(await screen.findByText('Asset saved.')).toBeTruthy();
    expect(router.refresh).toHaveBeenCalledTimes(1);
  });

  it('asks the user to reload when someone else saved first', async () => {
    mockFetchSequence({ status: 409, body: apiError('STALE_UPDATE') });
    render(<AssetForm {...OPTIONS} asset={ASSET} />);

    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));

    expect((await screen.findByRole('alert')).textContent).toMatch(/Reload the page/);
  });
});
