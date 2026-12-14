// Week 3, M7: transfers through the built web app (TRF-E01, TRF-E02). It continues from the
// returns scenario, in which the allocated monitor came back and is Available again. Approval is
// off (the allocation scenario turned it off), so an employee transfer waits only for the receiver.

function todayIn(timeZone) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

export async function runTransfers({ results, admin, roleClients }) {
  results.start('Asset transfers');
  const manager = roleClients.asset_manager?.client;
  const employee = roleClients.employee?.client;
  const departmentManager = roleClients.department_manager?.client;
  const settings = await admin.api('GET', '/settings');
  const today = todayIn(settings.json?.timeZone ?? 'UTC');

  const assets = await manager?.api('GET', '/assets?search=E2E%20allocated%20monitor');
  const asset = assets?.json?.items?.find((item) => item.name === 'E2E allocated monitor');
  const assetId = asset?.id ?? 'missing';
  const holders = await admin.api('GET', '/employees?search=E2E-H1');
  const holder = holders.json?.items?.find((item) => item.employeeCode === 'E2E-H1');
  const receivers = await admin.api('GET', '/employees?search=E2E-M1');
  const receiver = receivers.json?.items?.find((item) => item.employeeCode === 'E2E-M1');

  // The Employee holds the monitor again, so it can move between employees.
  const allocated = await manager?.api('POST', '/assignments', {
    assetId,
    employeeId: holder?.id,
    allocatedOn: today,
    condition: 'good',
  });
  const held = await employee?.api(
    'POST',
    `/assignments/${allocated?.json?.id ?? 'missing'}/acknowledge`,
  );
  results.check(
    'the Employee holds the monitor again',
    allocated?.status === 201 && held?.status === 200 && held.json?.status === 'active',
    `allocate ${allocated?.status}, acknowledge ${held?.status}`,
  );

  const locations = await admin.api('GET', '/locations?isActive=true&pageSize=50');
  const location = locations.json?.items?.find((item) => item.id !== asset?.location?.id);
  const moved = await manager?.api('POST', '/transfers', {
    assetId,
    kind: 'location',
    toLocationId: location?.id,
    transferDate: today,
    reason: 'E2E desk move',
  });
  const placed = await manager?.api('GET', `/assets/${assetId}`);
  results.check(
    'a location transfer completes at once and moves the asset',
    moved?.status === 201 &&
      moved.json?.status === 'completed' &&
      placed?.json?.location?.id === location?.id &&
      placed.json?.currentAssignment?.employee?.id === holder?.id,
    `status ${moved?.status} ${moved?.json?.code ?? moved?.json?.status ?? ''}`,
  );

  const department = await manager?.api('POST', '/transfers', {
    assetId,
    kind: 'department',
    toDepartmentId: receiver?.department?.id,
    transferDate: today,
    reason: 'E2E department move',
  });
  results.check(
    'a held asset cannot change department on its own (TRF-1)',
    department?.status === 409 && department.json?.code === 'TRANSFER_FOLLOWS_HOLDER',
    `status ${department?.status} ${department?.json?.code ?? ''}`,
  );

  const created = await manager?.api('POST', '/transfers', {
    assetId,
    kind: 'employee',
    toEmployeeId: receiver?.id,
    transferDate: today,
    reason: 'E2E handover',
  });
  const transferId = created?.json?.id ?? 'missing';
  const before = await manager?.api('GET', `/assets/${assetId}`);
  results.check(
    'an employee transfer waits for the receiver, and the holder keeps the asset (TRF-2)',
    created?.status === 201 &&
      created.json?.status === 'pending_acknowledgement' &&
      before?.json?.status === 'assigned' &&
      before.json?.currentAssignment?.employee?.id === holder?.id,
    `status ${created?.status} ${created?.json?.code ?? created?.json?.status ?? ''}`,
  );

  const staffList = await admin.api('GET', '/employees?search=E2E-S1');
  const staff = staffList.json?.items?.find((item) => item.employeeCode === 'E2E-S1');
  const second = await manager?.api('POST', '/transfers', {
    assetId,
    kind: 'employee',
    toEmployeeId: staff?.id,
    transferDate: today,
    reason: 'E2E second handover',
  });
  results.check(
    'a second transfer waits until the first is finished',
    second?.status === 409 && second.json?.code === 'TRANSFER_PENDING',
    `status ${second?.status} ${second?.json?.code ?? ''}`,
  );

  const notReceiver = await employee?.api('POST', `/transfers/${transferId}/acknowledge`);
  results.check(
    'only the receiver can acknowledge (the sender gets 404)',
    notReceiver?.status === 404,
    `status ${notReceiver?.status}`,
  );

  const incoming = await departmentManager?.page('/my-assets');
  results.check(
    'the receiver sees the incoming transfer on My assets',
    incoming?.status === 200 &&
      incoming.html.includes('Incoming transfers') &&
      incoming.html.includes(asset?.assetTag ?? 'missing'),
    `status ${incoming?.status}`,
  );

  const acknowledged = await departmentManager?.api('POST', `/transfers/${transferId}/acknowledge`);
  const after = await manager?.api('GET', `/assets/${assetId}`);
  const old = await manager?.api('GET', `/assignments/${allocated?.json?.id ?? 'missing'}`);
  results.check(
    'on acknowledgement the receiver holds the asset and the old allocation is closed',
    acknowledged?.status === 200 &&
      acknowledged.json?.status === 'completed' &&
      after?.json?.status === 'assigned' &&
      after.json?.currentAssignment?.employee?.id === receiver?.id &&
      after.json?.department?.id === receiver?.department?.id &&
      old?.json?.status === 'transferred',
    `acknowledge ${acknowledged?.status} ${acknowledged?.json?.code ?? ''}, old ${old?.json?.status}`,
  );

  const list = await manager?.page('/transfers');
  const record = await departmentManager?.page(`/transfers/${transferId}`);
  results.check(
    'the transfers list and the transfer record pages render',
    list?.status === 200 &&
      list.html.includes(asset?.assetTag ?? 'missing') &&
      record?.status === 200 &&
      record.html.includes('Transfer record'),
    `list ${list?.status}, record ${record?.status}`,
  );

  const refused = await employee?.api('GET', '/transfers');
  results.check(
    'an Employee cannot list all transfers',
    refused?.status === 403,
    `status ${refused?.status}`,
  );
}
