import type { AuditJson } from '@/lib/api-types';
import { toQuery } from '@/lib/query';

export const AUDIT_FILTERS = [
  'dateFrom',
  'dateTo',
  'actor',
  'action',
  'entityType',
  'entityId',
  'outcome',
] as const;
export type AuditFilterName = (typeof AUDIT_FILTERS)[number];
export type AuditFilters = Partial<Record<AuditFilterName, string>>;

export const OUTCOME_OPTIONS: readonly (readonly [string, string])[] = [
  ['success', 'Success'],
  ['failure', 'Failure'],
];

export function isReversedRange(filters: AuditFilters): boolean {
  const { dateFrom, dateTo } = filters;
  return dateFrom !== undefined && dateTo !== undefined && dateFrom > dateTo;
}

export function auditLogHref(filters: AuditFilters, page?: number): string {
  return `/audit-log${toQuery({ ...filters, page })}`;
}

/** Who acted; system actions (no signed-in user) have no actor. */
export function actorLabel(actor: { readonly email: string } | null): string {
  return actor === null ? 'System' : actor.email;
}

export function targetLabel(entityType: string, entityId: string | null): string {
  return entityId === null ? entityType : `${entityType} ${entityId}`;
}

function renderJson(value: AuditJson): string {
  return typeof value === 'string' ? value : JSON.stringify(value);
}

/** The metadata as label and value pairs, in the order written; nothing when there is none. */
export function metadataEntries(metadata: AuditJson): readonly (readonly [string, string])[] {
  if (metadata === null) return [];
  if (typeof metadata !== 'object' || Array.isArray(metadata)) {
    return [['Value', renderJson(metadata)]];
  }
  return Object.entries(metadata).map(([key, value]) => [key, renderJson(value)]);
}
