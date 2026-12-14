import { describe, expect, it } from 'vitest';
import type { MaintenanceStatus } from '@/lib/api-types';
import { isOpenMaintenance } from './maintenance-format';

const ALL: readonly MaintenanceStatus[] = [
  'open',
  'assigned',
  'in_progress',
  'pending_parts',
  'completed',
  'cancelled',
];

describe('isOpenMaintenance (MNT-4)', () => {
  it('treats open, assigned, in progress and waiting for parts as open', () => {
    expect(ALL.filter((status) => isOpenMaintenance(status))).toEqual([
      'open',
      'assigned',
      'in_progress',
      'pending_parts',
    ]);
  });
});
