import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { Transfer } from '@/lib/api-types';
import { describeMove, isOpenTransfer } from './transfer-format';
import { TransferRecord } from './transfer-record';

const BASE: Transfer = {
  id: 't-1',
  kind: 'employee',
  status: 'pending_acknowledgement',
  asset: { id: 'a-1', assetTag: 'AST-MONITOR-000001', name: 'Synthetic monitor' },
  fromEmployee: { id: 'e-1', employeeCode: 'E-1', fullName: 'Synthetic Sender' },
  toEmployee: { id: 'e-2', employeeCode: 'E-2', fullName: 'Synthetic Receiver' },
  fromDepartment: { id: 'd-1', code: 'IT', name: 'IT' },
  toDepartment: { id: 'd-2', code: 'HR', name: 'HR' },
  fromLocation: null,
  toLocation: null,
  fromAssignmentId: 'as-1',
  toAssignmentId: null,
  transferDate: '2026-12-14',
  reason: 'Synthetic reason',
  requestedBy: 'am@example.test',
  requestedAt: '2026-12-14T09:00:00.000Z',
  decidedBy: null,
  decidedAt: null,
  decisionReason: null,
  acknowledgedAt: null,
  cancelledBy: null,
  cancelledAt: null,
  cancelReason: null,
  completedAt: null,
  updatedAt: '2026-12-14T09:00:00.000Z',
};

afterEach(() => {
  cleanup();
});

describe('describeMove', () => {
  it('names people, departments or locations by kind', () => {
    expect(describeMove(BASE)).toEqual({
      from: 'Synthetic Sender (E-1)',
      to: 'Synthetic Receiver (E-2)',
    });
    expect(describeMove({ ...BASE, kind: 'department', fromDepartment: null })).toEqual({
      from: 'No department',
      to: 'HR',
    });
    expect(
      describeMove({
        ...BASE,
        kind: 'location',
        toLocation: { id: 'l-2', code: 'BR', name: 'Branch' },
      }),
    ).toEqual({ from: 'No location', to: 'Branch' });
  });

  it('knows which statuses are still open', () => {
    expect(isOpenTransfer('pending_approval')).toBe(true);
    expect(isOpenTransfer('pending_acknowledgement')).toBe(true);
    expect(isOpenTransfer('completed')).toBe(false);
    expect(isOpenTransfer('cancelled')).toBe(false);
  });
});

describe('TransferRecord (TRF-F04)', () => {
  it('shows from, to, status and reason', () => {
    render(<TransferRecord transfer={BASE} />);

    expect(screen.getByText('Synthetic Sender (E-1)')).toBeDefined();
    expect(screen.getByText('Synthetic Receiver (E-2)')).toBeDefined();
    expect(screen.getByText('Awaiting acknowledgement')).toBeDefined();
    expect(screen.getByText('Synthetic reason')).toBeDefined();
    expect(screen.getByText('Acknowledged by the receiver')).toBeDefined();
  });

  it('adds the decision and cancellation once they exist', () => {
    render(
      <TransferRecord
        transfer={{
          ...BASE,
          kind: 'location',
          status: 'cancelled',
          decidedBy: 'dm@example.test',
          decidedAt: '2026-12-14T10:00:00.000Z',
          decisionReason: 'Fine',
          cancelledBy: 'am@example.test',
          cancelledAt: '2026-12-14T11:00:00.000Z',
          cancelReason: 'Changed plans',
        }}
      />,
    );

    expect(screen.getByText('dm@example.test')).toBeDefined();
    expect(screen.getByText('Changed plans')).toBeDefined();
    expect(screen.queryByText('Acknowledged by the receiver')).toBeNull();
  });
});
