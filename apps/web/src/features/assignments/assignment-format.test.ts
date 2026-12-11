import { describe, expect, it } from 'vitest';
import { isPending, todayIn } from './assignment-format';

describe('todayIn', () => {
  const now = new Date('2026-12-11T20:30:00Z');

  it("uses the organization's time zone", () => {
    expect(todayIn('UTC', now)).toBe('2026-12-11');
    expect(todayIn('Asia/Kolkata', now)).toBe('2026-12-12');
  });

  it('falls back to UTC for an unknown zone', () => {
    expect(todayIn('Not/AZone', now)).toBe('2026-12-11');
  });
});

describe('isPending', () => {
  it('is true only before acknowledgement', () => {
    expect(isPending('pending_approval')).toBe(true);
    expect(isPending('pending_acknowledgement')).toBe(true);
    expect(isPending('active')).toBe(false);
    expect(isPending('cancelled')).toBe(false);
  });
});
