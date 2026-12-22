import type { ReactNode } from 'react';
import { Badge } from '@/design-system';
import type { Tone } from '@/design-system';
import type { LicenseState, LicenseType, SoftwareLicense } from '@/lib/api-types';

export const LICENCE_TYPE_LABELS: Readonly<Record<LicenseType, string>> = {
  subscription: 'Subscription',
  perpetual: 'Perpetual',
};

export const LICENCE_STATE_LABELS: Readonly<Record<LicenseState, string>> = {
  active: 'Active',
  expiring: 'Expiring',
  expired: 'Expired',
  closed: 'Closed',
};

const TONES: Readonly<Record<LicenseState, Tone>> = {
  active: 'success',
  expiring: 'warning',
  expired: 'danger',
  closed: 'neutral',
};

export function LicenceStateBadge({ state }: { readonly state: LicenseState }): ReactNode {
  return <Badge tone={TONES[state]}>{LICENCE_STATE_LABELS[state]}</Badge>;
}

/** Why no seat can be assigned now, or null when one can. The API checks again. */
export function seatBlocker(licence: SoftwareLicense): string | null {
  if (licence.state === 'closed') return 'This licence is closed. Reopen it to assign seats.';
  if (licence.state === 'expired') {
    return 'This licence has expired. Change the expiry date to assign seats.';
  }
  if (licence.usedSeats >= licence.totalSeats) {
    return 'Every seat is in use. Release one, or raise the total seats.';
  }
  return null;
}
