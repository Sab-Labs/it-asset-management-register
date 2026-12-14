import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DataTable, Pagination } from './table';

vi.mock('next/link', async () => (await import('@/testing/page-harness')).link);

afterEach(() => {
  cleanup();
});

interface Row {
  readonly id: string;
  readonly name: string;
  readonly code: string;
}

const ROWS: readonly Row[] = [
  { id: 'r1', name: 'Finance', code: 'FIN' },
  { id: 'r2', name: 'Operations', code: 'OPS' },
];

const hrefFor = (page: number): string => `/things?page=${String(page)}`;

describe('DataTable', () => {
  it('renders a captioned table with a header and a row per item', () => {
    render(
      <DataTable
        caption="Departments"
        columns={[
          { header: 'Name', cell: (row: Row) => row.name },
          { header: 'Code', cell: (row: Row) => row.code, muted: true },
        ]}
        rows={ROWS}
        rowKey={(row) => row.id}
      />,
    );

    const table = screen.getByRole('table', { name: 'Departments' });
    expect(within(table).getByRole('columnheader', { name: 'Name' })).toBeTruthy();
    expect(within(table).getByRole('columnheader', { name: 'Code' })).toBeTruthy();
    expect(within(table).getAllByRole('row')).toHaveLength(3);
    expect(within(table).getByRole('cell', { name: 'Operations' })).toBeTruthy();
    expect(within(table).getByRole('cell', { name: 'OPS' })).toBeTruthy();
  });

  it('renders only the header when there are no rows', () => {
    render(
      <DataTable
        caption="Departments"
        columns={[{ header: 'Name', cell: (row: Row) => row.name }]}
        rows={[]}
        rowKey={(row) => row.id}
      />,
    );

    expect(screen.getAllByRole('row')).toHaveLength(1);
    expect(screen.queryByRole('cell')).toBeNull();
  });
});

describe('Pagination', () => {
  it('shows a single result without page links', () => {
    render(<Pagination page={1} totalPages={1} totalItems={1} hrefFor={hrefFor} />);

    const nav = screen.getByRole('navigation', { name: 'Pagination' });
    expect(nav.textContent).toBe('1 result');
    expect(within(nav).queryByText('Previous')).toBeNull();
  });

  it('counts results in the plural', () => {
    render(<Pagination page={1} totalPages={1} totalItems={0} hrefFor={hrefFor} />);

    expect(screen.getByText('0 results')).toBeTruthy();
  });

  it('on the first page offers only Next', () => {
    render(<Pagination page={1} totalPages={3} totalItems={45} hrefFor={hrefFor} />);

    expect(screen.getByText('45 results · page 1 of 3')).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Previous' })).toBeNull();
    expect(screen.getByText('Previous').getAttribute('aria-disabled')).toBe('true');
    expect(screen.getByRole('link', { name: 'Next' }).getAttribute('href')).toBe('/things?page=2');
  });

  it('in the middle offers both directions', () => {
    render(<Pagination page={2} totalPages={3} totalItems={45} hrefFor={hrefFor} />);

    expect(screen.getByRole('link', { name: 'Previous' }).getAttribute('href')).toBe(
      '/things?page=1',
    );
    expect(screen.getByRole('link', { name: 'Next' }).getAttribute('href')).toBe('/things?page=3');
  });

  it('on the last page offers only Previous', () => {
    render(<Pagination page={3} totalPages={3} totalItems={45} hrefFor={hrefFor} />);

    expect(screen.getByRole('link', { name: 'Previous' })).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Next' })).toBeNull();
    expect(screen.getByText('Next').getAttribute('aria-disabled')).toBe('true');
  });
});
