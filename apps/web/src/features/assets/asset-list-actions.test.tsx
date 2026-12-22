import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { AssetExportAction, RegisterAssetAction } from './asset-list-actions';

afterEach(cleanup);

describe('RegisterAssetAction', () => {
  it('links to registration for a holder of assets.manage', () => {
    render(<RegisterAssetAction permissions={['assets.read', 'assets.manage']} />);

    expect(screen.getByRole('link', { name: 'Register asset' }).getAttribute('href')).toBe(
      '/assets/new',
    );
  });

  it('shows nothing without assets.manage', () => {
    const { container } = render(
      <RegisterAssetAction permissions={['assets.read', 'assets.export']} />,
    );

    expect(container.textContent).toBe('');
  });
});

describe('AssetExportAction', () => {
  it('exports the filtered list for a holder of assets.export, up to the limit', () => {
    render(
      <AssetExportAction
        permissions={['assets.export']}
        filters={{ status: 'lost', departmentId: 'd1' }}
        totalItems={5000}
      />,
    );

    expect(screen.getByRole('link', { name: 'Export CSV' }).getAttribute('href')).toBe(
      '/api/v1/assets/export?status=lost&departmentId=d1',
    );
  });

  it('explains instead of linking when more assets match than one export may hold', () => {
    render(<AssetExportAction permissions={['assets.export']} filters={{}} totalItems={5001} />);

    expect(screen.queryByRole('link', { name: 'Export CSV' })).toBeNull();
    expect(screen.getByText('Narrow the filters to 5,000 assets or fewer to export.')).toBeTruthy();
  });

  it('shows nothing without assets.export', () => {
    const { container } = render(
      <AssetExportAction
        permissions={['assets.read', 'assets.manage']}
        filters={{}}
        totalItems={1}
      />,
    );

    expect(container.textContent).toBe('');
  });
});
