import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { ReturnStatus } from '@/lib/api-types';
import { ReturnStatusBadge } from './return-status-badge';

afterEach(() => {
  cleanup();
});

const CASES: readonly (readonly [ReturnStatus, string])[] = [
  ['pending_inspection', 'Awaiting inspection'],
  ['completed', 'Completed'],
];

describe('ReturnStatusBadge', () => {
  it.each(CASES)('labels %s as %s', (status, label) => {
    render(<ReturnStatusBadge status={status} />);

    expect(screen.getByText(label)).toBeTruthy();
  });
});
