// Checks the finished database, so a run either produced what it promises or fails.

/** Each query returns the number of rows that break the rule; all of them must be zero. */
const RULES = {
  'the last status event of an asset matches its status': `
    SELECT count(*)::int AS broken FROM assets a
     WHERE a.status::text IS DISTINCT FROM (
       SELECT e.to_status::text FROM asset_lifecycle_events e
        WHERE e.asset_id = a.id ORDER BY e.created_at DESC LIMIT 1)`,
  'each status event starts where the one before it ended': `
    SELECT count(*)::int AS broken FROM (
      SELECT from_status, lag(to_status) OVER (PARTITION BY asset_id ORDER BY created_at) AS before
        FROM asset_lifecycle_events) steps
     WHERE from_status IS DISTINCT FROM before`,
  'an assigned asset has exactly one active holder': `
    SELECT count(*)::int AS broken FROM assets a
     WHERE a.status::text = 'assigned' AND 1 <> (
       SELECT count(*) FROM asset_assignments s
        WHERE s.asset_id = a.id AND s.status::text = 'active')`,
  'an available, lost or retired asset has no holder': `
    SELECT count(*)::int AS broken FROM assets a
     WHERE a.status::text IN ('available', 'lost', 'retired') AND EXISTS (
       SELECT 1 FROM asset_assignments s WHERE s.asset_id = a.id
          AND s.status::text IN ('active', 'pending_approval', 'pending_acknowledgement'))`,
  'a retired asset has a retirement record, and no other asset does': `
    SELECT count(*)::int AS broken FROM assets a
     WHERE (a.status::text = 'retired')
        <> EXISTS (SELECT 1 FROM asset_retirements r WHERE r.asset_id = a.id)`,
  'nobody who left still holds an asset': `
    SELECT count(*)::int AS broken FROM asset_assignments s
      JOIN employees e ON e.id = s.employee_id
     WHERE s.status::text = 'active' AND e.employment_status::text = 'inactive'`,
  'nobody allocated an asset to themselves': `
    SELECT count(*)::int AS broken FROM asset_assignments s
      JOIN employees e ON e.id = s.employee_id
     WHERE s.allocated_by_id = e.user_id
       AND NOT EXISTS (SELECT 1 FROM asset_transfers t WHERE t.to_assignment_id = s.id)`,
  'every assignment, return, transfer and repair has an audit entry': `
    SELECT count(*)::int AS broken FROM (
      SELECT id FROM asset_assignments s
       WHERE NOT EXISTS (SELECT 1 FROM asset_transfers t WHERE t.to_assignment_id = s.id)
      UNION ALL SELECT id FROM asset_returns
      UNION ALL SELECT id FROM asset_transfers
      UNION ALL SELECT id FROM asset_maintenance_requests) made
     WHERE NOT EXISTS (
       SELECT 1 FROM audit_logs l WHERE l.entity_id = made.id::text AND l.action LIKE '%.create')`,
  'history is spread over the past, not stamped with the time of the run': `
    SELECT count(*)::int AS broken FROM (
      SELECT created_at FROM assets
      UNION ALL SELECT created_at FROM asset_lifecycle_events
      UNION ALL SELECT created_at FROM notifications
      UNION ALL SELECT created_at FROM audit_logs) rows
     WHERE created_at >= date_trunc('day', now(), 'UTC')`,
};

function assertEqual(label, actual, expected) {
  if (actual !== expected) throw new Error(`Check failed: ${label}: ${actual}, not ${expected}`);
}

/** Throws on the first broken promise; returns row counts for the person running it. */
export async function verifySampleData(prisma, plan) {
  assertEqual('assets', await prisma.asset.count(), plan.assets.length);
  assertEqual('employees', await prisma.employee.count(), plan.employees.length);

  const assets = await prisma.asset.findMany({ select: { serialNumber: true, status: true } });
  const statusOf = new Map(assets.map((asset) => [asset.serialNumber, asset.status]));
  for (const { input, story, expectedStatus } of plan.assets) {
    assertEqual(`status of a "${story}" asset`, statusOf.get(input.serialNumber), expectedStatus);
  }
  for (const [label, sql] of Object.entries(RULES)) {
    const [{ broken }] = await prisma.$queryRawUnsafe(sql);
    assertEqual(label, broken, 0);
  }

  const statuses = Object.groupBy(assets, (asset) => asset.status);
  return {
    employees: await prisma.employee.count(),
    assets: assets.length,
    ...Object.fromEntries(
      Object.entries(statuses).map(([status, rows]) => [
        `  ${status.toLowerCase().replaceAll('_', ' ')}`,
        rows.length,
      ]),
    ),
    assignments: await prisma.assetAssignment.count(),
    returns: await prisma.assetReturn.count(),
    transfers: await prisma.assetTransfer.count(),
    'maintenance requests': await prisma.assetMaintenanceRequest.count(),
    'service contracts': await prisma.assetAmcContract.count(),
    retirements: await prisma.assetRetirement.count(),
    'status events': await prisma.assetLifecycleEvent.count(),
    notifications: await prisma.notification.count(),
    'audit entries': await prisma.auditLog.count(),
  };
}
