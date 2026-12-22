import { describe, expect, it } from 'vitest';
import type { Notification } from '@/lib/api-types';
import { notificationHref } from './notification-format';

const base: Notification = {
  id: 'n-1',
  type: 'asset_allocated',
  title: 'Asset allocated',
  message: 'AST-1 (Test laptop) was allocated.',
  assetId: 'a-1',
  entityType: 'assignment',
  entityId: 'e-1',
  readAt: null,
  createdAt: '2026-12-15T09:00:00.000Z',
};

describe('notificationHref (NOT-F02)', () => {
  it('opens the record each notification is about', () => {
    const cases: [Notification['entityType'], string][] = [
      ['asset', '/assets/e-1'],
      ['assignment', '/assignments/e-1'],
      ['return', '/returns/e-1'],
      ['transfer', '/transfers/e-1'],
      ['maintenance_request', '/maintenance/e-1'],
      ['amc_contract', '/assets/a-1'],
      ['software_license', '/assets/licences/e-1'],
    ];
    for (const [entityType, href] of cases) {
      expect(notificationHref({ ...base, entityType })).toBe(href);
    }
  });

  it('falls back to the asset, or to nothing, when a record is missing', () => {
    expect(notificationHref({ ...base, entityType: null, entityId: null })).toBe('/assets/a-1');
    expect(
      notificationHref({ ...base, entityType: null, entityId: null, assetId: null }),
    ).toBeNull();
    expect(notificationHref({ ...base, entityType: 'amc_contract', assetId: null })).toBeNull();
  });
});
