import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { AssignmentStatus } from '@/lib/api-types';
import { AssignmentStatusBadge } from './assignment-status-badge';

afterEach(() => {
  cleanup();
});

const CASES: readonly (readonly [AssignmentStatus, string])[] = [
  ['pending_approval', 'Awaiting approval'],
  ['pending_acknowledgement', 'Awaiting acknowledgement'],
  ['active', 'Active'],
  ['rejected', 'Rejected'],
  ['cancelled', 'Cancelled'],
  ['returned', 'Returned'],
  ['transferred', 'Transferred'],
];

describe('AssignmentStatusBadge', () => {
  it.each(CASES)('labels %s as %s', (status, label) => {
    render(<AssignmentStatusBadge status={status} />);

    expect(screen.getByText(label)).toBeTruthy();
  });
});
