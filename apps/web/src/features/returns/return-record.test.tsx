import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { AssetReturn } from '@/lib/api-types';
import { formatDateTime } from '@/lib/query';
import { ReturnRecord } from './return-record';

afterEach(() => {
  cleanup();
});

const INSPECTED_AT = '2026-12-06T09:00:00.000Z';
const ACKNOWLEDGED_AT = '2026-12-07T09:00:00.000Z';

const pending: AssetReturn = {
  id: '00000000-0000-4000-8000-00000000b501',
  status: 'pending_inspection',
  assignmentId: '00000000-0000-4000-8000-00000000a501',
  asset: { id: '00000000-0000-4000-8000-00000000a001', assetTag: 'AST-0001', name: 'Laptop' },
  employee: {
    id: '00000000-0000-4000-8000-0000000000e1',
    employeeCode: 'E-TEST',
    fullName: 'Test Person',
  },
  returnedOn: '2026-12-05',
  condition: 'fair',
  missingItems: null,
  damageNotes: null,
  remarks: null,
  processedBy: null,
  processedAt: '2026-12-05T09:00:00.000Z',
  inspectionOutcome: null,
  inspectionCondition: null,
  inspectionNotes: null,
  inspectedBy: null,
  inspectedAt: null,
  acknowledgedAt: null,
  updatedAt: '2026-12-05T09:00:00.000Z',
};

/** The value shown under a label in the record. */
function valueOf(label: string): string | null {
  const term = screen.getByText(label);
  return term.nextElementSibling?.textContent ?? null;
}

describe('ReturnRecord', () => {
  it('shows a return awaiting inspection with placeholders', () => {
    render(<ReturnRecord record={pending} />);

    expect(screen.getByText('Awaiting inspection')).toBeTruthy();
    expect(valueOf('Asset')).toBe('AST-0001 · Laptop');
    expect(valueOf('Returned by')).toBe('Test Person (E-TEST)');
    expect(valueOf('Condition at return')).toBe('Fair');
    for (const label of ['Missing items', 'Damage', 'Remarks', 'Processed by']) {
      expect(valueOf(label)).toBe('—');
    }
    expect(valueOf('Acknowledged by the employee')).toBe('Not yet');
    expect(screen.queryByText('Inspection outcome')).toBeNull();
  });

  it('shows what the inspection decided', () => {
    render(
      <ReturnRecord
        record={{
          ...pending,
          status: 'completed',
          missingItems: 'Charger',
          damageNotes: 'Scratched lid',
          remarks: 'Returned at desk',
          processedBy: 'manager@example.test',
          inspectionOutcome: 'maintenance',
          inspectionCondition: 'damaged',
          inspectionNotes: 'Screen flickers',
          inspectedBy: 'technician@example.test',
          inspectedAt: INSPECTED_AT,
          acknowledgedAt: ACKNOWLEDGED_AT,
        }}
      />,
    );

    expect(screen.getByText('Completed')).toBeTruthy();
    expect(valueOf('Missing items')).toBe('Charger');
    expect(valueOf('Damage')).toBe('Scratched lid');
    expect(valueOf('Remarks')).toBe('Returned at desk');
    expect(valueOf('Processed by')).toBe('manager@example.test');
    expect(valueOf('Inspection outcome')).toBe('Needs maintenance');
    expect(valueOf('Condition found')).toBe('Damaged');
    expect(valueOf('Inspection notes')).toBe('Screen flickers');
    expect(valueOf('Inspected by')).toBe('technician@example.test');
    expect(valueOf('Inspected')).toBe(formatDateTime(INSPECTED_AT));
    expect(valueOf('Acknowledged by the employee')).toBe(formatDateTime(ACKNOWLEDGED_AT));
  });

  it('shows placeholders for an inspection recorded without details', () => {
    render(<ReturnRecord record={{ ...pending, inspectedAt: INSPECTED_AT }} />);

    for (const label of [
      'Inspection outcome',
      'Condition found',
      'Inspection notes',
      'Inspected by',
    ]) {
      expect(valueOf(label)).toBe('—');
    }
  });

  it('labels a return closed by retirement as Retired (RTR-F06, RTR-1)', () => {
    render(
      <ReturnRecord
        record={{
          ...pending,
          status: 'completed',
          inspectionOutcome: 'retired',
          inspectionCondition: 'fair',
          inspectedBy: 'manager@example.test',
          inspectedAt: INSPECTED_AT,
        }}
      />,
    );

    expect(valueOf('Inspection outcome')).toBe('Retired');
  });
});
