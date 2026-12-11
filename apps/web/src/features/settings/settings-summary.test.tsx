import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { OrganizationSettings } from '@/lib/api-types';
import { SettingsSummary } from './settings-summary';

const SETTINGS: OrganizationSettings = {
  name: 'My Organization',
  currency: 'USD',
  timeZone: 'UTC',
  assetTagPrefix: 'AST',
  allocationApprovalEnabled: false,
  warrantyReminderDays: [90, 60, 30, 0],
  updatedAt: '2026-12-10T08:00:00.000Z',
};

afterEach(() => {
  cleanup();
});

describe('SettingsSummary', () => {
  it('lists every value read-only', () => {
    render(<SettingsSummary settings={SETTINGS} />);

    for (const text of ['My Organization', 'USD', 'UTC', 'AST', 'Not required', '90, 60, 30, 0']) {
      expect(screen.getByText(text)).toBeTruthy();
    }
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('says when allocation approval is required', () => {
    render(<SettingsSummary settings={{ ...SETTINGS, allocationApprovalEnabled: true }} />);

    expect(screen.getByText('Required')).toBeTruthy();
  });
});
