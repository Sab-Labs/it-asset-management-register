// Week 2, M5: returns through the built web app (RET-E01, RET-E02). It continues from the
// allocation scenario, in which the Employee acknowledged an allocated monitor.

function todayIn(timeZone) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

export async function runReturns({ results, admin, roleClients }) {
  results.start('Asset returns');
  const manager = roleClients.asset_manager?.client;
  const employee = roleClients.employee?.client;

  const active = await manager?.api('GET', '/assignments?status=active');
  const assignment = active?.json?.items?.find(
    (item) => item.asset?.name === 'E2E allocated monitor',
  );
  const assetId = assignment?.asset?.id ?? 'missing';
  const settings = await admin.api('GET', '/settings');
  const returnedOn = todayIn(settings.json?.timeZone ?? 'UTC');

  const created = await manager?.api('POST', '/returns', {
    assignmentId: assignment?.id,
    returnedOn,
    condition: 'fair',
    missingItems: 'E2E charger',
  });
  const returnId = created?.json?.id ?? 'missing';
  results.check(
    'an Asset Manager processes the return, which awaits inspection',
    created?.status === 201 && created.json?.status === 'pending_inspection',
    `status ${created?.status} ${created?.json?.code ?? ''}`,
  );

  const pending = await manager?.api('GET', `/assets/${assetId}`);
  const realloc = await manager?.api('POST', '/assignments', {
    assetId,
    employeeId: assignment?.employee?.id,
    allocatedOn: returnedOn,
    condition: 'good',
  });
  results.check(
    'the returned asset is Pending inspection and cannot be allocated (BR-19)',
    pending?.json?.status === 'pending_inspection' &&
      realloc?.status === 409 &&
      realloc.json?.code === 'ASSET_NOT_AVAILABLE',
    `asset ${pending?.json?.status}, allocation ${realloc?.status} ${realloc?.json?.code ?? ''}`,
  );

  const queue = await manager?.page('/returns?status=pending_inspection');
  results.check(
    'the inspection queue lists the return',
    queue?.status === 200 && queue.html.includes(assignment?.asset?.assetTag ?? 'missing'),
    `status ${queue?.status}`,
  );

  const mine = await employee?.page('/my-assets');
  const acknowledged = await employee?.api('POST', `/returns/${returnId}/acknowledge`);
  results.check(
    'the Employee sees the return on My assets and acknowledges it',
    mine?.status === 200 &&
      mine.html.includes('My returns') &&
      acknowledged?.status === 200 &&
      acknowledged.json?.acknowledgedAt !== null,
    `page ${mine?.status}, acknowledge ${acknowledged?.status}`,
  );

  const refused = await employee?.api('POST', `/returns/${returnId}/inspect`, {
    outcome: 'available',
    condition: 'good',
  });
  results.check(
    'an Employee cannot inspect a return',
    refused?.status === 403,
    `status ${refused?.status}`,
  );

  const inspected = await manager?.api('POST', `/returns/${returnId}/inspect`, {
    outcome: 'available',
    condition: 'good',
  });
  const after = await manager?.api('GET', `/assets/${assetId}`);
  results.check(
    'inspection makes the asset Available again (BR-20)',
    inspected?.status === 200 &&
      inspected.json?.status === 'completed' &&
      after?.json?.status === 'available' &&
      after.json?.currentAssignment === null,
    `inspect ${inspected?.status}, asset ${after?.json?.status}`,
  );

  const record = await employee?.page(`/returns/${returnId}`);
  results.check(
    'the return record page renders for the Employee',
    record?.status === 200 && record.html.includes('Return record'),
    `status ${record?.status}`,
  );
}
