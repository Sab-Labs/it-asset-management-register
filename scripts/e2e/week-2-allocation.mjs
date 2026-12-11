// Week 2, M4: allocation through the built web app (ALC-E01, ALC-E02). The settings scenario
// leaves approval on, so this first checks the ALC-3 refusal for an employee with no department,
// then turns approval off so the allocation waits only for acknowledgement.
import { employeeBody } from './lib.mjs';

function todayIn(timeZone) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

export async function runAllocation({ results, admin, roleClients }) {
  results.start('Asset allocation');
  const manager = roleClients.asset_manager?.client;
  const employee = roleClients.employee?.client;

  const holder = await admin.api(
    'POST',
    '/employees',
    employeeBody({
      employeeCode: 'E2E-H1',
      fullName: 'Test Holder',
      email: 'e2e-holder@example.test',
      userId: roleClients.employee?.userId ?? null,
    }),
  );
  results.check(
    'the Employee user gets an employee record',
    holder.status === 201,
    String(holder.status),
  );

  const categories = await admin.api('GET', '/asset-categories?search=MONITOR');
  const monitor = categories.json?.items?.find((item) => item.code === 'MONITOR');
  const asset = await manager?.api('POST', '/assets', {
    name: 'E2E allocated monitor',
    categoryId: monitor?.id,
    condition: 'good',
  });
  const settings = await admin.api('GET', '/settings');
  const allocatedOn = todayIn(settings.json?.timeZone ?? 'UTC');

  const noApprover = await manager?.api('POST', '/assignments', {
    assetId: asset?.json?.id,
    employeeId: holder.json?.id,
    allocatedOn,
    condition: 'good',
  });
  results.check(
    'with approval on, an employee with no department cannot be allocated to (ALC-3)',
    settings.json?.allocationApprovalEnabled === true &&
      noApprover?.status === 409 &&
      noApprover.json?.code === 'NO_APPROVER',
    `approval ${String(settings.json?.allocationApprovalEnabled)}, status ${noApprover?.status} ${noApprover?.json?.code ?? ''}`,
  );

  const current = settings.json ?? {};
  const approvalOff = await admin.api('PATCH', '/settings', {
    name: current.name,
    currency: current.currency,
    timeZone: current.timeZone,
    assetTagPrefix: current.assetTagPrefix,
    allocationApprovalEnabled: false,
    warrantyReminderDays: current.warrantyReminderDays,
    expectedUpdatedAt: current.updatedAt,
  });
  results.check(
    'Super Admin turns approval off',
    approvalOff.status === 200 && approvalOff.json?.allocationApprovalEnabled === false,
    `status ${approvalOff.status}`,
  );

  const created = await manager?.api('POST', '/assignments', {
    assetId: asset?.json?.id,
    employeeId: holder.json?.id,
    allocatedOn,
    condition: 'good',
    remarks: 'E2E allocation',
  });
  const assignmentId = created?.json?.id ?? 'missing';
  results.check(
    'an Asset Manager allocates an asset, which waits for acknowledgement',
    created?.status === 201 && created.json?.status === 'pending_acknowledgement',
    `status ${created?.status} ${created?.json?.code ?? created?.json?.status ?? ''}`,
  );

  const again = await manager?.api('POST', '/assignments', {
    assetId: asset?.json?.id,
    employeeId: holder.json?.id,
    allocatedOn,
    condition: 'good',
  });
  results.check(
    'the reserved asset cannot be allocated twice',
    again?.status === 409 && again.json?.code === 'ASSET_NOT_AVAILABLE',
    `status ${again?.status} ${again?.json?.code ?? ''}`,
  );

  const myPage = await employee?.page('/my-assets');
  results.check(
    'the Employee sees the allocation on My assets',
    myPage?.status === 200 && myPage.html.includes(asset?.json?.assetTag ?? 'missing'),
    `status ${myPage?.status}`,
  );

  const acknowledged = await employee?.api('POST', `/assignments/${assignmentId}/acknowledge`);
  results.check(
    'the Employee acknowledges, and the assignment is active',
    acknowledged?.status === 200 && acknowledged.json?.status === 'active',
    `status ${acknowledged?.status} ${acknowledged?.json?.code ?? ''}`,
  );

  const after = await manager?.api('GET', `/assets/${asset?.json?.id ?? 'missing'}`);
  results.check(
    'the asset is now Assigned to the Employee',
    after?.json?.status === 'assigned' &&
      after.json?.currentAssignment?.employee?.id === holder.json?.id,
    `status ${after?.json?.status}`,
  );

  const own = await employee?.api('GET', `/assets/${asset?.json?.id ?? 'missing'}`);
  const others = await manager?.api('GET', '/assets?search=E2E%20monitor');
  const other = others?.json?.items?.find((item) => item.name === 'E2E monitor');
  const hidden = await employee?.api('GET', `/assets/${other?.id ?? 'missing'}`);
  results.check(
    'the Employee can open the asset they hold, and not another one',
    own?.status === 200 && hidden?.status === 404,
    `own ${own?.status}, other ${hidden?.status}`,
  );

  const record = await employee?.page(`/assignments/${assignmentId}`);
  results.check(
    'the allocation record page renders for the Employee',
    record?.status === 200 && record.html.includes('Allocation record'),
    `status ${record?.status}`,
  );
}
