import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { AssetStatus } from '@/lib/api-types';
import { AssetStatusBadge } from './asset-status-badge';

afterEach(() => {
  cleanup();
});

const CASES: readonly (readonly [AssetStatus, string])[] = [
  ['available', 'Available'],
  ['reserved', 'Reserved'],
  ['assigned', 'Assigned'],
  ['pending_inspection', 'Pending inspection'],
  ['maintenance', 'Maintenance'],
  ['retired', 'Retired'],
  ['lost', 'Lost'],
];

describe('AssetStatusBadge', () => {
  it.each(CASES)('labels %s as %s', (status, label) => {
    render(<AssetStatusBadge status={status} />);

    expect(screen.getByText(label)).toBeTruthy();
  });
});
