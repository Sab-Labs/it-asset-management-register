import type { ReactNode } from 'react';
import { Badge } from '@/design-system';
import type { Tone } from '@/design-system';
import type { Expiry, ExpiryState } from '@/lib/api-types';

const TONES: Readonly<Record<ExpiryState, Tone>> = {
  active: 'success',
  expiring: 'warning',
  expired: 'danger',
};

function days(count: number): string {
  return count === 1 ? '1 day' : `${String(count)} days`;
}

/** Plain words for an expiry: days left, today, or how long ago it ended. */
export function describeExpiry(expiry: Expiry): string {
  if (expiry.state === 'expired') return `Expired ${days(-expiry.daysLeft)} ago`;
  if (expiry.daysLeft === 0) return 'Expires today';
  const left = `Expires in ${days(expiry.daysLeft)}`;
  return expiry.state === 'expiring' ? left : `Active · ${days(expiry.daysLeft)} left`;
}

export function ExpiryBadge({ expiry }: { readonly expiry: Expiry | null }): ReactNode {
  if (expiry === null) return <Badge>No end date</Badge>;
  return <Badge tone={TONES[expiry.state]}>{describeExpiry(expiry)}</Badge>;
}

/** The reminder interval an expiring item has reached, such as "30-day reminder". */
export function describeReminder(expiry: Expiry): string {
  if (expiry.reminderDay === null) return '—';
  return expiry.reminderDay === 0
    ? 'Expiry-day reminder'
    : `${String(expiry.reminderDay)}-day reminder`;
}
