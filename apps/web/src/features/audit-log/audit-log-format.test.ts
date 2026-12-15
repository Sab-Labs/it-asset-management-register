import { describe, expect, it } from 'vitest';
import {
  actorLabel,
  auditLogHref,
  isReversedRange,
  metadataEntries,
  targetLabel,
} from './audit-log-format';

describe('audit log formatting', () => {
  it('names system actions and the target', () => {
    expect(actorLabel(null)).toBe('System');
    expect(actorLabel({ email: 'admin@example.test' })).toBe('admin@example.test');
    expect(targetLabel('system', null)).toBe('system');
    expect(targetLabel('asset', 'A-1')).toBe('asset A-1');
  });

  it('detects a reversed range only when both dates are given', () => {
    expect(isReversedRange({ dateFrom: '2026-02-01', dateTo: '2026-01-01' })).toBe(true);
    expect(isReversedRange({ dateFrom: '2026-01-01', dateTo: '2026-01-01' })).toBe(false);
    expect(isReversedRange({ dateFrom: '2026-02-01' })).toBe(false);
  });

  it('keeps the filters in page links', () => {
    expect(auditLogHref({ action: 'asset.', outcome: 'failure' }, 2)).toBe(
      '/audit-log?action=asset.&outcome=failure&page=2',
    );
    expect(auditLogHref({})).toBe('/audit-log');
  });

  it('lists metadata entries in order, as text', () => {
    expect(metadataEntries(null)).toEqual([]);
    expect(metadataEntries({ assetTag: 'AST-1', rowCount: 3, filters: ['status'] })).toEqual([
      ['assetTag', 'AST-1'],
      ['rowCount', '3'],
      ['filters', '["status"]'],
    ]);
    expect(metadataEntries('note')).toEqual([['Value', 'note']]);
    expect(metadataEntries([1, 2])).toEqual([['Value', '[1,2]']]);
  });
});
