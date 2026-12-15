import type { DisposalMethod, LifecycleStage } from '@/lib/api-types';

export const DISPOSAL_METHODS: readonly DisposalMethod[] = [
  'sold',
  'donated',
  'recycled',
  'scrapped',
  'returned_to_vendor',
  'other',
];

export const DISPOSAL_METHOD_LABELS: Readonly<Record<DisposalMethod, string>> = {
  sold: 'Sold',
  donated: 'Donated',
  recycled: 'Recycled',
  scrapped: 'Scrapped',
  returned_to_vendor: 'Returned to vendor',
  other: 'Other',
};

/** REQ Module 11, in lifecycle order. */
export const LIFECYCLE_STAGE_LABELS: Readonly<Record<LifecycleStage, string>> = {
  procurement: 'Procurement',
  registration: 'Registration',
  available: 'Available',
  allocation: 'Allocation',
  active_usage: 'Active usage',
  maintenance: 'Maintenance',
  return: 'Return',
  reallocation: 'Reallocation',
  retirement: 'Retirement',
};

/** Statuses retirement may start from (FUN-22); held and retired assets cannot be retired. */
export const RETIRABLE_STATUSES = [
  'available',
  'pending_inspection',
  'maintenance',
  'lost',
] as const;
