import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { apiError, mockFetchSequence } from '@/testing/fetch-mock';
import { initialValues } from './form-spec';
import { ResourceForm } from './resource-form';
import { LOCATION_FIELDS, departmentFields } from './resources';

const router = { replace: vi.fn(), refresh: vi.fn(), push: vi.fn() };

vi.mock('next/navigation', () => ({
  useRouter: () => router,
  usePathname: () => '/locations',
}));

beforeAll(() => {
  HTMLDialogElement.prototype.showModal ??= function showModal(this: HTMLDialogElement) {
    this.open = true;
  };
  HTMLDialogElement.prototype.close ??= function close(this: HTMLDialogElement) {
    this.open = false;
  };
});

beforeEach(() => {
  router.push.mockReset();
  router.refresh.mockReset();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('ResourceForm', () => {
  it('creates a record and opens it', async () => {
    const { calls } = mockFetchSequence({ status: 201, body: { id: 'loc-1' } });
    render(
      <ResourceForm
        fields={LOCATION_FIELDS}
        initial={initialValues(LOCATION_FIELDS)}
        mode="create"
        apiPath="/locations"
        basePath="/locations"
        submitLabel="Create location"
      />,
    );
    fireEvent.change(screen.getByLabelText('Code'), { target: { value: 'blr-hq' } });
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Bengaluru HQ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create location' }));
    await waitFor(() => expect(router.push).toHaveBeenCalledWith('/locations/loc-1?created=1'));
    expect(calls[0]).toEqual({
      url: '/api/v1/locations',
      method: 'POST',
      body: { code: 'BLR-HQ', name: 'Bengaluru HQ', address: null },
    });
  });

  it('updates without the code and with the copy it was based on', async () => {
    const { calls } = mockFetchSequence({ status: 200, body: {} });
    render(
      <ResourceForm
        fields={LOCATION_FIELDS}
        initial={{ code: 'HQ', name: 'Old', address: '' }}
        mode="update"
        apiPath="/locations/loc-1"
        basePath="/locations"
        expectedUpdatedAt="2026-12-01T00:00:00.000Z"
        submitLabel="Save changes"
      />,
    );
    expect(screen.queryByLabelText('Code')).toBeNull();
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'New' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(await screen.findByText('Changes saved.')).toBeTruthy();
    expect(calls[0]).toEqual({
      url: '/api/v1/locations/loc-1',
      method: 'PATCH',
      body: { name: 'New', address: null, expectedUpdatedAt: '2026-12-01T00:00:00.000Z' },
    });
    expect(router.refresh).toHaveBeenCalled();
  });

  it('offers None for an optional link and sends null', async () => {
    const fields = departmentFields([{ value: 'emp-1', label: 'Asha (E1)' }]);
    const { calls } = mockFetchSequence({ status: 200, body: {} });
    render(
      <ResourceForm
        fields={fields}
        initial={{ code: 'FIN', name: 'Finance', description: '', managerEmployeeId: 'emp-1' }}
        mode="update"
        apiPath="/departments/d1"
        basePath="/departments"
        expectedUpdatedAt="t"
        submitLabel="Save changes"
      />,
    );
    fireEvent.change(screen.getByLabelText('Head of department'), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0]?.body).toMatchObject({ managerEmployeeId: null });
  });

  it('shows the API refusal', async () => {
    mockFetchSequence({ status: 409, body: apiError('CODE_TAKEN') });
    render(
      <ResourceForm
        fields={LOCATION_FIELDS}
        initial={{ code: 'HQ', name: 'HQ', address: '' }}
        mode="create"
        apiPath="/locations"
        basePath="/locations"
        submitLabel="Create location"
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Create location' }));
    expect((await screen.findByRole('alert')).textContent).toMatch(/already uses this code/);
    expect(router.push).not.toHaveBeenCalled();
  });
});
