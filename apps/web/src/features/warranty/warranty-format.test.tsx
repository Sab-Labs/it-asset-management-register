import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { describeExpiry, describeReminder, ExpiryBadge } from './warranty-format';

afterEach(() => {
  cleanup();
});

describe('describeExpiry (WAR-F03)', () => {
  it('words each state and the days left', () => {
    expect(describeExpiry({ state: 'active', daysLeft: 120, reminderDay: null })).toBe(
      'Active · 120 days left',
    );
    expect(describeExpiry({ state: 'expiring', daysLeft: 20, reminderDay: 30 })).toBe(
      'Expires in 20 days',
    );
    expect(describeExpiry({ state: 'expiring', daysLeft: 1, reminderDay: 30 })).toBe(
      'Expires in 1 day',
    );
    expect(describeExpiry({ state: 'expiring', daysLeft: 0, reminderDay: 0 })).toBe(
      'Expires today',
    );
    expect(describeExpiry({ state: 'expired', daysLeft: -1, reminderDay: null })).toBe(
      'Expired 1 day ago',
    );
    expect(describeExpiry({ state: 'expired', daysLeft: -45, reminderDay: null })).toBe(
      'Expired 45 days ago',
    );
  });
});

describe('describeReminder (WAR-F03)', () => {
  it('names the interval reached, the expiry day, or none', () => {
    expect(describeReminder({ state: 'expiring', daysLeft: 20, reminderDay: 30 })).toBe(
      '30-day reminder',
    );
    expect(describeReminder({ state: 'expiring', daysLeft: 0, reminderDay: 0 })).toBe(
      'Expiry-day reminder',
    );
    expect(describeReminder({ state: 'expired', daysLeft: -3, reminderDay: null })).toBe('—');
  });
});

describe('ExpiryBadge (WAR-F03)', () => {
  it('shows the expiry words, or that there is no end date', () => {
    render(
      <>
        <ExpiryBadge expiry={{ state: 'expired', daysLeft: -2, reminderDay: null }} />
        <ExpiryBadge expiry={null} />
      </>,
    );

    expect(screen.getByText('Expired 2 days ago')).toBeTruthy();
    expect(screen.getByText('No end date')).toBeTruthy();
  });
});
