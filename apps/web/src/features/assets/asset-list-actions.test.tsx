import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { AssetListActions } from './asset-list-actions';

afterEach(cleanup);

describe('AssetListActions', () => {
  it('offers register and export to a holder of both permissions, with the filters', () => {
    render(
      <AssetListActions
        permissions={['assets.manage', 'assets.export']}
        filters={{ status: 'lost' }}
        totalItems={5000}
      />,
    );

    expect(screen.getByRole('link', { name: 'Register asset' }).getAttribute('href')).toBe(
      '/assets/new',
    );
    expect(screen.getByRole('link', { name: 'Export CSV' }).getAttribute('href')).toBe(
      '/api/v1/assets/export?status=lost',
    );
  });

  it('hides export from a caller without assets.export', () => {
    render(
      <AssetListActions
        permissions={['assets.read', 'assets.manage']}
        filters={{}}
        totalItems={1}
      />,
    );

    expect(screen.queryByRole('link', { name: 'Export CSV' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Register asset' })).toBeTruthy();
  });

  it('explains instead of linking when more assets match than one export may hold', () => {
    render(<AssetListActions permissions={['assets.export']} filters={{}} totalItems={5001} />);

    expect(screen.queryByRole('link', { name: 'Export CSV' })).toBeNull();
    expect(screen.getByText('Narrow the filters to 5,000 assets or fewer to export.')).toBeTruthy();
  });

  it('shows nothing to a reader only', () => {
    const { container } = render(
      <AssetListActions permissions={['assets.read.department']} filters={{}} totalItems={1} />,
    );

    expect(container.textContent).toBe('');
  });
});
