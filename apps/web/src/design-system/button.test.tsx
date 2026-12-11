import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { DownloadLink } from './button';

afterEach(cleanup);

describe('DownloadLink', () => {
  it('renders a plain anchor that downloads, not a client-side route', () => {
    render(<DownloadLink href="/api/v1/assets/export?status=lost">Export CSV</DownloadLink>);

    const link = screen.getByRole('link', { name: 'Export CSV' });
    expect(link.getAttribute('href')).toBe('/api/v1/assets/export?status=lost');
    expect(link.hasAttribute('download')).toBe(true);
  });
});
