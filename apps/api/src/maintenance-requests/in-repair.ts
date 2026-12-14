import { conflict } from '../common/app-error';
import type { DatabaseClient } from '../database/prisma.service';
import { IN_REPAIR_STATUSES } from './maintenance-rules';

/**
 * MNT-3: whether work on the asset is under way. Read inside the caller's serializable
 * transaction, so a repair that starts at the same moment makes one of the two fail.
 */
export async function isInRepair(database: DatabaseClient, assetId: string): Promise<boolean> {
  const count = await database.assetMaintenanceRequest.count({
    where: { assetId, status: { in: IN_REPAIR_STATUSES } },
  });
  return count > 0;
}

export function maintenanceInProgress(): never {
  throw conflict(
    'MAINTENANCE_IN_PROGRESS',
    'This asset is being repaired. Wait until the maintenance request is completed or cancelled',
  );
}
