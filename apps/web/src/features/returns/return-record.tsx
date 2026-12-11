import type { ReactNode } from 'react';
import { DetailList } from '@/design-system';
import { CONDITION_LABELS, formatDate } from '@/features/assets/asset-format';
import type { AssetReturn } from '@/lib/api-types';
import { formatDateTime } from '@/lib/query';
import { OUTCOME_LABELS } from './return-format';
import { ReturnStatusBadge } from './return-status-badge';

function text(value: string | null): string {
  return value ?? '—';
}

/** The return record (REQ Module 7): what came back, in what state, and what inspection decided. */
export function ReturnRecord({ record }: { readonly record: AssetReturn }): ReactNode {
  return (
    <DetailList
      items={[
        { label: 'Status', value: <ReturnStatusBadge status={record.status} /> },
        { label: 'Asset', value: `${record.asset.assetTag} · ${record.asset.name}` },
        {
          label: 'Returned by',
          value: `${record.employee.fullName} (${record.employee.employeeCode})`,
        },
        { label: 'Return date', value: formatDate(record.returnedOn) },
        { label: 'Condition at return', value: CONDITION_LABELS[record.condition] },
        { label: 'Missing items', value: text(record.missingItems) },
        { label: 'Damage', value: text(record.damageNotes) },
        { label: 'Remarks', value: text(record.remarks) },
        { label: 'Processed by', value: text(record.processedBy) },
        { label: 'Processed', value: formatDateTime(record.processedAt) },
        ...(record.inspectedAt === null
          ? []
          : [
              {
                label: 'Inspection outcome',
                value:
                  record.inspectionOutcome === null
                    ? '—'
                    : OUTCOME_LABELS[record.inspectionOutcome],
              },
              {
                label: 'Condition found',
                value:
                  record.inspectionCondition === null
                    ? '—'
                    : CONDITION_LABELS[record.inspectionCondition],
              },
              { label: 'Inspection notes', value: text(record.inspectionNotes) },
              { label: 'Inspected by', value: text(record.inspectedBy) },
              { label: 'Inspected', value: formatDateTime(record.inspectedAt) },
            ]),
        {
          label: 'Acknowledged by the employee',
          value: record.acknowledgedAt === null ? 'Not yet' : formatDateTime(record.acknowledgedAt),
        },
      ]}
    />
  );
}
