import type { ReactNode } from 'react';
import { DetailList } from '@/design-system';
import { CONDITION_LABELS, formatDate } from '@/features/assets/asset-format';
import type { Assignment } from '@/lib/api-types';
import { formatDateTime } from '@/lib/query';
import { AssignmentStatusBadge } from './assignment-status-badge';

function text(value: string | null): string {
  return value ?? '—';
}

/** The allocation record (REQ Module 6 step 6): every field, laid out for reading or printing. */
export function AssignmentRecord({ assignment }: { readonly assignment: Assignment }): ReactNode {
  return (
    <DetailList
      items={[
        { label: 'Status', value: <AssignmentStatusBadge status={assignment.status} /> },
        { label: 'Asset', value: `${assignment.asset.assetTag} · ${assignment.asset.name}` },
        {
          label: 'Employee',
          value: `${assignment.employee.fullName} (${assignment.employee.employeeCode})`,
        },
        { label: 'Allocation date', value: formatDate(assignment.allocatedOn) },
        { label: 'Condition at allocation', value: CONDITION_LABELS[assignment.condition] },
        { label: 'Remarks', value: text(assignment.remarks) },
        { label: 'Allocated by', value: text(assignment.allocatedBy) },
        { label: 'Recorded', value: formatDateTime(assignment.allocatedAt) },
        ...(assignment.decidedAt === null
          ? []
          : [
              { label: 'Decided by', value: text(assignment.decidedBy) },
              { label: 'Decided', value: formatDateTime(assignment.decidedAt) },
              { label: 'Decision reason', value: text(assignment.decisionReason) },
            ]),
        {
          label: 'Acknowledged by the employee',
          value:
            assignment.acknowledgedAt === null
              ? 'Not yet'
              : formatDateTime(assignment.acknowledgedAt),
        },
        ...(assignment.cancelledAt === null
          ? []
          : [
              { label: 'Cancelled by', value: text(assignment.cancelledBy) },
              { label: 'Cancelled', value: formatDateTime(assignment.cancelledAt) },
              { label: 'Cancellation reason', value: text(assignment.cancelReason) },
            ]),
      ]}
    />
  );
}
