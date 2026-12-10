import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CustomFieldDefinition } from '@/lib/api-types';
import {
  CustomFieldsEditor,
  MAX_CUSTOM_FIELDS,
  duplicateKey,
  replaceAt,
} from './custom-fields-editor';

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
