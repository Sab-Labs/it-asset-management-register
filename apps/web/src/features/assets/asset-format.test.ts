import { describe, expect, it } from 'vitest';
import { CONDITION_LABELS, formatDate, formatMoney, STATUS_LABELS } from './asset-format';

describe('formatMoney', () => {
  it('shows an amount in the organization currency', () => {
    expect(formatMoney('1250.00', 'USD')).toBe('US$1,250.00');
    expect(formatMoney('0', 'INR')).toBe('₹0.00');
  });

  it('shows a dash when there is no amount', () => {
    expect(formatMoney(null, 'USD')).toBe('—');
  });
});

describe('formatDate', () => {
  it('shows a calendar date without shifting it across time zones', () => {
    expect(formatDate('2026-11-30')).toBe('30 Nov 2026');
    expect(formatDate('2026-01-01')).toBe('1 Jan 2026');
  });

  it('shows a dash when there is no date', () => {
    expect(formatDate(null)).toBe('—');
  });
});

describe('labels', () => {
  it('names every status and condition', () => {
    expect(STATUS_LABELS).toEqual({
      available: 'Available',
      reserved: 'Reserved',
      assigned: 'Assigned',
      pending_inspection: 'Pending inspection',
      maintenance: 'Maintenance',
      retired: 'Retired',
      lost: 'Lost',
    });
    expect(CONDITION_LABELS).toEqual({
      new: 'New',
      good: 'Good',
      fair: 'Fair',
      damaged: 'Damaged',
    });
  });
});
