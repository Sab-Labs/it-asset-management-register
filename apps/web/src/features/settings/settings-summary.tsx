import type { ReactNode } from 'react';
import { DetailList } from '@/design-system';
import type { OrganizationSettings } from '@/lib/api-types';
import { formatReminderDays } from './reminder-days';

/** The settings for users who may read but not change them. */
export function SettingsSummary({
  settings,
}: {
  readonly settings: OrganizationSettings;
}): ReactNode {
  return (
    <DetailList
      items={[
        { label: 'Organization name', value: settings.name },
        { label: 'Currency', value: settings.currency },
        { label: 'Time zone', value: settings.timeZone },
        { label: 'Asset tag prefix', value: settings.assetTagPrefix },
        {
          label: 'Allocation approval',
          value: settings.allocationApprovalEnabled ? 'Required' : 'Not required',
        },
        {
          label: 'Warranty reminder days',
          value: formatReminderDays(settings.warrantyReminderDays),
        },
      ]}
    />
  );
}
