import type { LicenseSeat, SoftwareLicense } from '@/lib/api-types';

export const LICENCE_ID = '00000000-0000-4000-8000-00000000e701';

/** Synthetic records for the licence tests. */
export const licence: SoftwareLicense = {
  id: LICENCE_ID,
  name: 'Office Suite',
  publisher: 'Contoso',
  vendor: 'Synthetic Reseller',
  type: 'subscription',
  totalSeats: 10,
  usedSeats: 8,
  startDate: '2027-01-01',
  expiryDate: '2027-12-31',
  cost: '12000.00',
  invoiceNumber: 'INV-77',
  keyReference: 'Synthetic vault entry 7',
  notes: null,
  isClosed: false,
  state: 'active',
  createdAt: '2026-12-01T10:00:00.000Z',
  updatedAt: '2026-12-02T10:00:00.000Z',
};

export const seat: LicenseSeat = {
  id: '00000000-0000-4000-8000-00000000e801',
  employee: {
    id: '00000000-0000-4000-8000-0000000000e2',
    employeeCode: 'E-2',
    fullName: 'Holder Person',
  },
  assignedAt: '2026-12-03T10:00:00.000Z',
  releasedAt: null,
};
