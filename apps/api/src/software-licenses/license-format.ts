import type { LicenseType } from '../generated/prisma/enums';
import type { LicenseTerm, LicenseTypeCode } from './license-rules';

const TO_DB: Record<LicenseTypeCode, LicenseType> = {
  subscription: 'SUBSCRIPTION',
  perpetual: 'PERPETUAL',
};
const FROM_DB: Record<LicenseType, LicenseTypeCode> = {
  SUBSCRIPTION: 'subscription',
  PERPETUAL: 'perpetual',
};

export const toDbLicenseType = (type: LicenseTypeCode): LicenseType => TO_DB[type];
export const fromDbLicenseType = (type: LicenseType): LicenseTypeCode => FROM_DB[type];

export function dateOnly(value: Date | null): string | null {
  return value === null ? null : value.toISOString().slice(0, 10);
}

export function toDate(value: string): Date {
  return new Date(`${value}T00:00:00Z`);
}

export function termOf(license: { isClosed: boolean; expiryDate: Date | null }): LicenseTerm {
  return { isClosed: license.isClosed, expiryDate: dateOnly(license.expiryDate) };
}
