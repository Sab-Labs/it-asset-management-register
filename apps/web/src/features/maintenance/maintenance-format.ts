import type { Tone } from '@/design-system';
import type { MaintenancePriority, MaintenanceStatus } from '@/lib/api-types';

export const MAINTENANCE_STATUS_LABELS: Readonly<Record<MaintenanceStatus, string>> = {
  open: 'Open',
  assigned: 'Assigned',
  in_progress: 'In progress',
  pending_parts: 'Waiting for parts',
  completed: 'Completed',
  cancelled: 'Cancelled',
};

export const MAINTENANCE_STATUS_TONES: Readonly<Record<MaintenanceStatus, Tone>> = {
  open: 'warning',
  assigned: 'info',
  in_progress: 'info',
  pending_parts: 'warning',
  completed: 'success',
  cancelled: 'neutral',
};

export const MAINTENANCE_PRIORITY_LABELS: Readonly<Record<MaintenancePriority, string>> = {
  low: 'Low',
  medium: 'Medium',
  high: 'High',
  critical: 'Critical',
};

const OPEN: readonly MaintenanceStatus[] = ['open', 'assigned', 'in_progress', 'pending_parts'];

export function isOpenMaintenance(status: MaintenanceStatus): boolean {
  return OPEN.includes(status);
}
