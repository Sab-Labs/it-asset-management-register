import { badRequest } from '../common/app-error';

/**
 * Straight-line depreciation, calculated when read (FUN-14, DEP-1, DPR-4).
 * Money is handled as whole cents in BigInt so no figure is ever rounded twice
 * and large costs stay exact.
 */

export const MIN_USEFUL_LIFE_YEARS = 1;
export const MAX_USEFUL_LIFE_YEARS = 50;
/** A percent from 0 to 100 with up to two decimals. */
export const RESIDUAL_PERCENT_PATTERN = /^(100(\.0{1,2})?|\d{1,2}(\.\d{1,2})?)$/;

export type MissingSetting = 'purchaseCost' | 'purchaseDate' | 'usefulLifeYears';

export interface DepreciationInput {
  readonly purchaseCost: string | null;
  readonly purchaseDate: string | null;
  readonly usefulLifeYears: number | null;
  readonly residualValue: string | null;
  /** The date the figures are calculated for (YYYY-MM-DD). */
  readonly asOf: string;
}

export interface ScheduleYear {
  readonly year: number;
  readonly startDate: string;
  readonly endDate: string;
  readonly depreciation: string;
  readonly closingBookValue: string;
}

export interface NotConfigured {
  readonly configured: false;
  readonly missing: MissingSetting[];
}

export interface Depreciation {
  readonly configured: true;
  readonly purchaseCost: string;
  readonly residualValue: string | null;
  readonly usefulLifeYears: number;
  readonly startDate: string;
  readonly endDate: string;
  readonly asOf: string;
  readonly monthsElapsed: number;
  readonly annualDepreciation: string;
  readonly accumulatedDepreciation: string;
  readonly bookValue: string;
  readonly fullyDepreciated: boolean;
  readonly schedule: ScheduleYear[];
}

export type DepreciationResult = Depreciation | NotConfigured;

interface DateParts {
  readonly year: number;
  readonly month: number;
  readonly day: number;
}

/** Dates arrive validated as YYYY-MM-DD. */
function parseDate(text: string): DateParts {
  return {
    year: Number(text.slice(0, 4)),
    month: Number(text.slice(5, 7)),
    day: Number(text.slice(8, 10)),
  };
}

function formatDate({ year, month, day }: DateParts): string {
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/** Adds whole years, keeping the day but clamping it to the month end (29 Feb → 28 Feb). */
function addYears(text: string, years: number): string {
  const { year, month, day } = parseDate(text);
  const target = year + years;
  return formatDate({ year: target, month, day: Math.min(day, daysInMonth(target, month)) });
}

/** Whole calendar months from start to end; 0 when end is not after start. */
export function fullMonthsBetween(start: string, end: string): number {
  const from = parseDate(start);
  const to = parseDate(end);
  const months = (to.year - from.year) * 12 + (to.month - from.month) - (to.day < from.day ? 1 : 0);
  return Math.max(0, months);
}

/** Figures stop on the retirement date when it comes first. */
export function asOfDate(today: string, retirementDate: string | null): string {
  return retirementDate !== null && retirementDate < today ? retirementDate : today;
}

/** Amounts arrive validated: digits with up to two decimals, never negative. */
function toCents(money: string): bigint {
  const dot = money.indexOf('.');
  const whole = dot === -1 ? money : money.slice(0, dot);
  const fraction = dot === -1 ? '' : money.slice(dot + 1);
  return BigInt(whole) * 100n + BigInt(fraction.padEnd(2, '0'));
}

function toHundredths(percent: string): bigint {
  return toCents(percent);
}

/** Every figure is at least zero: the residual never exceeds the cost (BR-38). */
function formatCents(cents: bigint): string {
  return `${String(cents / 100n)}.${String(cents % 100n).padStart(2, '0')}`;
}

/** Rounds numerator ÷ denominator half up; both are non-negative. */
function divideRounded(numerator: bigint, denominator: bigint): bigint {
  return (numerator * 2n + denominator) / (denominator * 2n);
}

/** The category's residual percent applied to a cost, rounded to the cent (DPR-3). */
export function defaultResidual(cost: string | null, percent: string | null): string | null {
  if (cost === null || percent === null) {
    return null;
  }
  return formatCents(divideRounded(toCents(cost) * toHundredths(percent), 10000n));
}

/** BR-38: a residual value needs a purchase cost and may not exceed it. */
export function assertResidual(residual: string | null, cost: string | null): void {
  if (residual === null) {
    return;
  }
  if (cost === null || toCents(residual) > toCents(cost)) {
    throw badRequest(
      'INVALID_RESIDUAL_VALUE',
      'The residual value needs a purchase cost and may not exceed it',
    );
  }
}

export function calculateDepreciation(input: DepreciationInput): DepreciationResult {
  const { purchaseCost, purchaseDate, usefulLifeYears } = input;
  if (purchaseCost === null || purchaseDate === null || usefulLifeYears === null) {
    const missing: MissingSetting[] = [];
    if (purchaseCost === null) missing.push('purchaseCost');
    if (purchaseDate === null) missing.push('purchaseDate');
    if (usefulLifeYears === null) missing.push('usefulLifeYears');
    return { configured: false, missing };
  }

  const cost = toCents(purchaseCost);
  const residual = input.residualValue === null ? 0n : toCents(input.residualValue);
  const depreciable = cost - residual;
  const life = BigInt(usefulLifeYears);
  const totalMonths = usefulLifeYears * 12;
  const monthsElapsed = fullMonthsBetween(purchaseDate, input.asOf);
  const counted = BigInt(Math.min(monthsElapsed, totalMonths));
  const accumulated = divideRounded(depreciable * counted, BigInt(totalMonths));

  // Each year's figure is the change in the rounded running total, so the
  // years add up exactly to the depreciable amount (DPR-4).
  const schedule: ScheduleYear[] = [];
  let previous = 0n;
  for (let year = 1; year <= usefulLifeYears; year += 1) {
    const runningTotal = divideRounded(depreciable * BigInt(year), life);
    schedule.push({
      year,
      startDate: addYears(purchaseDate, year - 1),
      endDate: addYears(purchaseDate, year),
      depreciation: formatCents(runningTotal - previous),
      closingBookValue: formatCents(cost - runningTotal),
    });
    previous = runningTotal;
  }

  return {
    configured: true,
    purchaseCost: formatCents(cost),
    residualValue: input.residualValue === null ? null : formatCents(residual),
    usefulLifeYears,
    startDate: purchaseDate,
    endDate: addYears(purchaseDate, usefulLifeYears),
    asOf: input.asOf,
    monthsElapsed,
    annualDepreciation: formatCents(divideRounded(depreciable, life)),
    accumulatedDepreciation: formatCents(accumulated),
    bookValue: formatCents(cost - accumulated),
    fullyDepreciated: monthsElapsed >= totalMonths || depreciable === 0n,
    schedule,
  };
}
