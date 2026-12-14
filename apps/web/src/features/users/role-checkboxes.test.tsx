import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Role } from '@/lib/api-types';
import { RoleCheckboxes } from './role-checkboxes';

afterEach(() => {
  cleanup();
});

const ROLES: readonly Role[] = [
  {
    code: 'asset_manager',
    name: 'Asset Manager',
    isSystem: true,
    permissions: [
      { code: 'assets.read', description: 'Read assets' },
      { code: 'assets.manage', description: 'Manage assets' },
    ],
  },
  { code: 'employee', name: 'Employee', isSystem: true, permissions: [] },
];

function checkbox(name: string): HTMLInputElement {
  const element = screen.getByRole('checkbox', { name: new RegExp(name) });
  if (!(element instanceof HTMLInputElement)) throw new Error('not an input');
  return element;
}

describe('RoleCheckboxes', () => {
  it('shows one checkbox per role with its permission count and selection', () => {
    render(<RoleCheckboxes roles={ROLES} selected={['employee']} onChange={vi.fn()} />);

    expect(screen.getByRole('group', { name: 'Roles' })).toBeTruthy();
    expect(screen.getByText('2 permissions')).toBeTruthy();
    expect(screen.getByText('0 permissions')).toBeTruthy();
    expect(checkbox('Asset Manager').checked).toBe(false);
    expect(checkbox('Employee').checked).toBe(true);
  });

  it('adds a role when it is ticked', () => {
    const onChange = vi.fn();
    render(<RoleCheckboxes roles={ROLES} selected={['employee']} onChange={onChange} />);

    fireEvent.click(checkbox('Asset Manager'));

    expect(onChange).toHaveBeenCalledWith(['employee', 'asset_manager']);
  });

  it('removes a role when it is cleared', () => {
    const onChange = vi.fn();
    render(
      <RoleCheckboxes roles={ROLES} selected={['employee', 'asset_manager']} onChange={onChange} />,
    );

    fireEvent.click(checkbox('Employee'));

    expect(onChange).toHaveBeenCalledWith(['asset_manager']);
  });

  it('can be disabled as a whole', () => {
    render(<RoleCheckboxes roles={ROLES} selected={[]} onChange={vi.fn()} disabled />);

    expect(screen.getByRole('group', { name: 'Roles' }).hasAttribute('disabled')).toBe(true);
  });

  it('is enabled by default', () => {
    render(<RoleCheckboxes roles={ROLES} selected={[]} onChange={vi.fn()} />);

    expect(screen.getByRole('group', { name: 'Roles' }).hasAttribute('disabled')).toBe(false);
  });
});
