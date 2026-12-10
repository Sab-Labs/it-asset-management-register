import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CustomFieldDefinition } from '@/lib/api-types';
import { apiError, mockFetchSequence } from '@/testing/fetch-mock';
import { CategoryForm } from './category-form';
import {
  CustomFieldsEditor,
  MAX_CUSTOM_FIELDS,
  duplicateKey,
  replaceAt,
} from './custom-fields-editor';
import { initialValues } from './form-spec';
import { ResourceForm } from './resource-form';
import { CATEGORY_FIELDS, LOCATION_FIELDS, departmentFields } from './resources';
import { RecordStatusPanel } from './status-panel';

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

describe('RecordStatusPanel', () => {
  function confirm(label: string): void {
    fireEvent.click(screen.getByRole('button', { name: label }));
    const dialog = screen.getByRole('dialog', { hidden: true });
    fireEvent.click(within(dialog).getByRole('button', { name: label, hidden: true }));
  }

  it('deactivates after confirmation', async () => {
    const { calls } = mockFetchSequence({ status: 200, body: {} });
    render(
      <RecordStatusPanel
        apiPath="/departments/d1"
        recordLabel="Finance"
        isActive
        expectedUpdatedAt="t"
        deactivateNote="Note"
      />,
    );
    confirm('Deactivate');
    expect(await screen.findByText('Deactivated.')).toBeTruthy();
    expect(calls[0]).toEqual({
      url: '/api/v1/departments/d1/status',
      method: 'PATCH',
      body: { isActive: false, expectedUpdatedAt: 't' },
    });
  });

  it('explains why deactivation was refused', async () => {
    mockFetchSequence({ status: 409, body: apiError('DEPARTMENT_HAS_EMPLOYEES') });
    render(
      <RecordStatusPanel
        apiPath="/departments/d1"
        recordLabel="Finance"
        isActive
        expectedUpdatedAt="t"
        deactivateNote="Note"
      />,
    );
    confirm('Deactivate');
    expect((await screen.findByRole('alert')).textContent).toMatch(/DEPARTMENT_HAS_EMPLOYEES/);
  });

  it('activates an inactive record', async () => {
    const { calls } = mockFetchSequence({ status: 200, body: {} });
    render(
      <RecordStatusPanel
        apiPath="/locations/l1"
        recordLabel="HQ"
        isActive={false}
        expectedUpdatedAt="t"
        deactivateNote="Note"
      />,
    );
    confirm('Activate');
    expect(await screen.findByText('Activated.')).toBeTruthy();
    expect(calls[0]?.body).toEqual({ isActive: true, expectedUpdatedAt: 't' });
  });
});

describe('custom field helpers', () => {
  it('replaceAt changes one item only', () => {
    expect(replaceAt(['a', 'b', 'c'], 1, 'x')).toEqual(['a', 'x', 'c']);
  });

  it('duplicateKey finds the first repeated key', () => {
    const field = (key: string): CustomFieldDefinition => ({
      key,
      label: key,
      type: 'text',
      required: false,
    });
    expect(duplicateKey([field('a'), field('b')])).toBeUndefined();
    expect(duplicateKey([field('a'), field('b'), field('a')])).toBe('a');
  });
});

describe('CustomFieldsEditor', () => {
  const ram: CustomFieldDefinition = { key: 'ramGb', label: 'RAM', type: 'number', required: true };

  it('edits, adds and removes fields', () => {
    const onChange = vi.fn();
    render(<CustomFieldsEditor value={[ram]} onChange={onChange} />);
    fireEvent.change(screen.getByLabelText('Label 1'), { target: { value: 'Memory' } });
    expect(onChange).toHaveBeenLastCalledWith([{ ...ram, label: 'Memory' }]);
    fireEvent.change(screen.getByLabelText('Key 1'), { target: { value: 'memoryGb' } });
    expect(onChange).toHaveBeenLastCalledWith([{ ...ram, key: 'memoryGb' }]);
    fireEvent.change(screen.getByLabelText('Type 1'), { target: { value: 'text' } });
    expect(onChange).toHaveBeenLastCalledWith([{ ...ram, type: 'text' }]);
    fireEvent.click(screen.getByLabelText(/Required 1/));
    expect(onChange).toHaveBeenLastCalledWith([{ ...ram, required: false }]);
    fireEvent.click(screen.getByRole('button', { name: 'Add field' }));
    expect(onChange).toHaveBeenLastCalledWith([
      ram,
      { key: '', label: '', type: 'text', required: false },
    ]);
    fireEvent.click(screen.getByRole('button', { name: 'Remove field 1' }));
    expect(onChange).toHaveBeenLastCalledWith([]);
  });

  it('marks a duplicated key', () => {
    render(<CustomFieldsEditor value={[ram, { ...ram, label: 'Other' }]} onChange={vi.fn()} />);
    expect(screen.getAllByText('This key is used twice.')).toHaveLength(2);
  });

  it('stops at the maximum number of fields', () => {
    const many = Array.from({ length: MAX_CUSTOM_FIELDS }, (_, index) => ({
      ...ram,
      key: `field${String(index)}`,
    }));
    render(<CustomFieldsEditor value={many} onChange={vi.fn()} />);
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Add field' }).disabled).toBe(
      true,
    );
  });
});

describe('CategoryForm', () => {
  it('sends the custom field list with the category', async () => {
    const { calls } = mockFetchSequence({ status: 201, body: { id: 'cat-1' } });
    render(
      <CategoryForm
        fields={CATEGORY_FIELDS}
        initial={{ code: 'LAPTOP2', name: 'Rugged laptop', description: '' }}
        initialCustomFields={[]}
        mode="create"
        apiPath="/asset-categories"
        submitLabel="Create category"
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Add field' }));
    fireEvent.change(screen.getByLabelText('Key 1'), { target: { value: 'ramGb' } });
    fireEvent.change(screen.getByLabelText('Label 1'), { target: { value: 'RAM' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create category' }));
    await waitFor(() =>
      expect(router.push).toHaveBeenCalledWith('/asset-categories/cat-1?created=1'),
    );
    expect(calls[0]?.body).toEqual({
      code: 'LAPTOP2',
      name: 'Rugged laptop',
      description: null,
      customFieldDefinitions: [{ key: 'ramGb', label: 'RAM', type: 'text', required: false }],
    });
  });
});
