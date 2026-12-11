import type { AssetCondition, AssetStatus } from '@/lib/api-types';

export const STATUS_LABELS: Readonly<Record<AssetStatus, string>> = {
  available: 'Available',
  reserved: 'Reserved',
  assigned: 'Assigned',
  pending_inspection: 'Pending inspection',
  maintenance: 'Maintenance',
  retired: 'Retired',
  lost: 'Lost',
};

export const CONDITION_LABELS: Readonly<Record<AssetCondition, string>> = {
  new: 'New',
  good: 'Good',
  fair: 'Fair',
  damaged: 'Damaged',
};

/** The API sends money as a decimal string; it is shown in the organization's currency. */
export function formatMoney(amount: string | null, currency: string): string {
  if (amount === null) return '—';
  return new Intl.NumberFormat('en-GB', { style: 'currency', currency }).format(Number(amount));
}

/** A calendar date (YYYY-MM-DD), read as UTC so it never moves by a day in another zone. */
export function formatDate(value: string | null): string {
  if (value === null) return '—';
  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${value}T00:00:00.000Z`));
}
