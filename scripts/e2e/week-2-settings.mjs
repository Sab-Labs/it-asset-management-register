// Week 2, M1: organization settings through the built web app (SET-E01 to SET-E03).
// The audit check (SET-E04) runs with the other audit-row checks in run.mjs.

export async function runSettings({ results, admin, roleClients }) {
  results.start('Organization settings');

  const page = await admin.page('/settings');
  results.check(
    'Super Admin opens /settings',
    page.status === 200 && page.html.includes('Save settings'),
    `status ${page.status}`,
  );

  const before = await admin.api('GET', '/settings');
  results.check('Super Admin reads the settings', before.status === 200, `status ${before.status}`);
  const current = before.json ?? {};

  const changed = await admin.api('PATCH', '/settings', {
    name: current.name,
    currency: current.currency,
    timeZone: current.timeZone,
    assetTagPrefix: 'E2E',
    allocationApprovalEnabled: true,
    warrantyReminderDays: current.warrantyReminderDays,
    expectedUpdatedAt: current.updatedAt,
  });
  results.check(
    'Super Admin changes the tag prefix and the approval setting',
    changed.status === 200 &&
      changed.json?.assetTagPrefix === 'E2E' &&
      changed.json?.allocationApprovalEnabled === true,
    `status ${changed.status} ${changed.json?.code ?? ''}`,
  );

  const employee = roleClients.employee?.client;
  const seen = await employee?.api('GET', '/settings');
  results.check(
    'an Employee reads the new values',
    seen?.status === 200 &&
      seen.json?.assetTagPrefix === 'E2E' &&
      seen.json?.allocationApprovalEnabled === true,
    `status ${seen?.status}`,
  );

  const employeePage = await employee?.page('/settings');
  results.check(
    'an Employee sees the settings read-only',
    employeePage?.status === 200 &&
      employeePage.html.includes('E2E') &&
      !employeePage.html.includes('Save settings'),
    `status ${employeePage?.status}`,
  );

  const manager = roleClients.asset_manager?.client;
  const refused = await manager?.api('PATCH', '/settings', {
    name: 'Not allowed',
    currency: current.currency,
    timeZone: current.timeZone,
    assetTagPrefix: 'NO',
    allocationApprovalEnabled: false,
    warrantyReminderDays: current.warrantyReminderDays,
    expectedUpdatedAt: changed.json?.updatedAt,
  });
  results.check(
    'an Asset Manager cannot change the settings',
    refused?.status === 403 && refused.json?.code === 'FORBIDDEN',
    `status ${refused?.status}`,
  );
}
