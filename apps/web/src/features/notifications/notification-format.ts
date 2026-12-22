import type { Notification, NotificationType } from '@/lib/api-types';

export const NOTIFICATION_TYPE_LABELS: Record<NotificationType, string> = {
  asset_allocated: 'Allocation',
  asset_returned: 'Return',
  asset_transferred: 'Transfer',
  maintenance_created: 'Maintenance',
  maintenance_completed: 'Maintenance',
  asset_retired: 'Retirement',
  warranty_expiry: 'Warranty',
  amc_expiry: 'AMC',
  license_expiry: 'Licence',
};

export const READ_FILTER_LABELS = { unread: 'Unread', read: 'Read' } as const;

/** The page a notification opens; the target page checks access again. */
export function notificationHref(notification: Notification): string | null {
  const { entityType, entityId, assetId } = notification;
  if (entityType === null || entityId === null) {
    return assetId === null ? null : `/assets/${assetId}`;
  }
  switch (entityType) {
    case 'asset':
      return `/assets/${entityId}`;
    case 'assignment':
      return `/assignments/${entityId}`;
    case 'return':
      return `/returns/${entityId}`;
    case 'transfer':
      return `/transfers/${entityId}`;
    case 'maintenance_request':
      return `/maintenance/${entityId}`;
    case 'software_license':
      return `/assets/licences/${entityId}`;
    case 'amc_contract':
      return assetId === null ? null : `/assets/${assetId}`;
  }
}
