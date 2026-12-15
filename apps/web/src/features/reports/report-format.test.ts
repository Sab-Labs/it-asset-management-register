import { describe, expect, it } from 'vitest';
import type { ReportColumn } from '@/lib/api-types';
import { formatCell, isReversedRange, reportExportHref, reportHref } from './report-format';

const column = (type: ReportColumn['type']): ReportColumn => ({ key: 'k', label: 'K', type });

describe('formatCell (RPT-F02)', () => {
  it('formats each column type, and blanks as a dash', () => {
    expect(formatCell(column('text'), 'AST-1', 'USD')).toBe('AST-1');
    expect(formatCell(column('date'), '2026-01-15', 'USD')).toBe('15 Jan 2026');
    expect(formatCell(column('money'), '1250.50', 'USD')).toBe('US$1,250.50');
    expect(formatCell(column('number'), -3, 'USD')).toBe('-3');
    expect(formatCell(column('money'), null, 'USD')).toBe('—');
  });
});

describe('report links (RPT-F03)', () => {
  const filters = { status: 'available', dateFrom: '2026-01-01' };

  it('keeps the filters on the page and download links', () => {
    expect(reportHref('asset-register', filters, 2)).toBe(
      '/reports/asset-register?status=available&dateFrom=2026-01-01&page=2',
    );
    expect(reportHref('asset-register', {})).toBe('/reports/asset-register');
    expect(reportExportHref('amc-expiry', filters, 'xlsx')).toBe(
      '/api/v1/reports/amc-expiry/export?status=available&dateFrom=2026-01-01&format=xlsx',
    );
  });

  it('spots a start date after the end date', () => {
    expect(isReversedRange({ dateFrom: '2026-02-01', dateTo: '2026-01-31' })).toBe(true);
    expect(isReversedRange({ dateFrom: '2026-01-31', dateTo: '2026-01-31' })).toBe(false);
    expect(isReversedRange({ dateFrom: '2026-02-01' })).toBe(false);
  });
});
