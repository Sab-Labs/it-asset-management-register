import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RecordHeader } from './record-header';

vi.mock('next/link', async () => (await import('@/testing/page-harness')).link);

afterEach(() => {
  cleanup();
});

function renderHeader(justCreated: boolean): void {
  render(
    <RecordHeader
      title="Finance"
      description="Department FIN"
      backHref="/departments"
      backLabel="All departments"
      justCreated={justCreated}
    />,
  );
}

describe('RecordHeader', () => {
  it('shows the record title with a way back', () => {
    renderHeader(false);

    expect(screen.getByRole('heading', { name: 'Finance' })).toBeTruthy();
    expect(screen.getByText('Department FIN')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'All departments' }).getAttribute('href')).toBe(
      '/departments',
    );
    expect(screen.queryByText('Created.')).toBeNull();
  });

  it('confirms a record that was just created', () => {
    renderHeader(true);

    expect(screen.getByRole('status').textContent).toBe('Created.');
  });
});
