import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { Assignment } from '@/lib/api-types';
import { formatDateTime } from '@/lib/query';
import { AssignmentRecord } from './assignment-record';

afterEach(() => {
  cleanup();
});

const DECIDED_AT = '2026-12-03T09:00:00.000Z';
const ACKNOWLEDGED_AT = '2026-12-04T09:00:00.000Z';
const CANCELLED_AT = '2026-12-05T09:00:00.000Z';

const pending: Assignment = {
  id: '00000000-0000-4000-8000-00000000a501',
  status: 'pending_approval',
  asset: { id: '00000000-0000-4000-8000-00000000a001', assetTag: 'AST-0001', name: 'Laptop' },
  employee: {
    id: '00000000-0000-4000-8000-0000000000e1',
    employeeCode: 'E-TEST',
    fullName: 'Test Person',
  },
  allocatedOn: '2026-12-02',
  condition: 'good',
  remarks: null,
  allocatedBy: null,
  allocatedAt: '2026-12-02T09:00:00.000Z',
  decidedBy: null,
  decidedAt: null,
  decisionReason: null,
  acknowledgedAt: null,
  cancelledBy: null,
  cancelledAt: null,
  cancelReason: null,
  updatedAt: '2026-12-02T09:00:00.000Z',
};

/** The value shown under a label in the record. */
function valueOf(label: string): string | null {
  const term = screen.getByText(label);
  return term.nextElementSibling?.textContent ?? null;
}

describe('AssignmentRecord', () => {
  it('shows a new allocation with placeholders for what is not known yet', () => {
    render(<AssignmentRecord assignment={pending} />);

    expect(screen.getByText('Awaiting approval')).toBeTruthy();
    expect(valueOf('Asset')).toBe('AST-0001 · Laptop');
    expect(valueOf('Employee')).toBe('Test Person (E-TEST)');
    expect(valueOf('Condition at allocation')).toBe('Good');
    expect(valueOf('Remarks')).toBe('—');
    expect(valueOf('Allocated by')).toBe('—');
    expect(valueOf('Acknowledged by the employee')).toBe('Not yet');
    for (const label of ['Decided by', 'Decision reason', 'Cancelled by', 'Cancellation reason']) {
      expect(screen.queryByText(label)).toBeNull();
    }
  });

  it('shows the decision and acknowledgement once they happen', () => {
    render(
      <AssignmentRecord
        assignment={{
          ...pending,
          status: 'active',
          remarks: 'With charger',
          allocatedBy: 'manager@example.test',
          decidedBy: 'approver@example.test',
          decidedAt: DECIDED_AT,
          decisionReason: 'Approved for project',
          acknowledgedAt: ACKNOWLEDGED_AT,
        }}
      />,
    );

    expect(valueOf('Remarks')).toBe('With charger');
    expect(valueOf('Allocated by')).toBe('manager@example.test');
    expect(valueOf('Decided by')).toBe('approver@example.test');
    expect(valueOf('Decided')).toBe(formatDateTime(DECIDED_AT));
    expect(valueOf('Decision reason')).toBe('Approved for project');
    expect(valueOf('Acknowledged by the employee')).toBe(formatDateTime(ACKNOWLEDGED_AT));
  });

  it('shows placeholders for a decision recorded without details', () => {
    render(<AssignmentRecord assignment={{ ...pending, decidedAt: DECIDED_AT }} />);

    expect(valueOf('Decided by')).toBe('—');
    expect(valueOf('Decision reason')).toBe('—');
  });

  it('shows who cancelled the allocation and why', () => {
    render(
      <AssignmentRecord
        assignment={{
          ...pending,
          status: 'cancelled',
          cancelledBy: 'manager@example.test',
          cancelledAt: CANCELLED_AT,
          cancelReason: 'Raised in error',
        }}
      />,
    );

    expect(valueOf('Status')).toBe('Cancelled');
    expect(screen.getByText('Cancelled', { selector: 'dt' }).nextElementSibling?.textContent).toBe(
      formatDateTime(CANCELLED_AT),
    );
    expect(valueOf('Cancelled by')).toBe('manager@example.test');
    expect(valueOf('Cancellation reason')).toBe('Raised in error');
  });
});
