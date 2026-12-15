import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { mockFetchSequence } from '@/testing/fetch-mock';
import { CategoryForm } from './category-form';
import { CATEGORY_FIELDS } from './resources';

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
      defaultUsefulLifeYears: null,
      defaultResidualPercent: null,
    });
  });

  it('sends the depreciation defaults, keeping typed text the API must check (DPR-F05)', async () => {
    const { calls } = mockFetchSequence(
      { status: 200, body: { id: 'cat-1' } },
      { status: 200, body: { id: 'cat-1' } },
    );
    render(
      <CategoryForm
        fields={CATEGORY_FIELDS}
        initial={{ code: 'LAPTOP', name: 'Laptop', description: '' }}
        initialCustomFields={[]}
        initialDefaults={{ usefulLifeYears: 4, residualPercent: '10.00' }}
        mode="update"
        apiPath="/asset-categories/cat-1"
        expectedUpdatedAt="2026-12-01T10:00:00.000Z"
        submitLabel="Save changes"
      />,
    );
    expect(screen.getByLabelText<HTMLInputElement>('Default useful life (years)').value).toBe('4');

    fireEvent.change(screen.getByLabelText('Default residual value (% of cost)'), {
      target: { value: ' 12.5 ' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0]?.body).toMatchObject({
      defaultUsefulLifeYears: 4,
      defaultResidualPercent: '12.5',
    });

    fireEvent.change(screen.getByLabelText('Default useful life (years)'), {
      target: { value: 'six' },
    });
    fireEvent.change(screen.getByLabelText('Default residual value (% of cost)'), {
      target: { value: '' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(calls).toHaveLength(2));
    expect(calls[1]?.body).toMatchObject({
      defaultUsefulLifeYears: 'six',
      defaultResidualPercent: null,
    });
  });
});
