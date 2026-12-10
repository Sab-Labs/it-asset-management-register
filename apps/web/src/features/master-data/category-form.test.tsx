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
    });
  });
});
