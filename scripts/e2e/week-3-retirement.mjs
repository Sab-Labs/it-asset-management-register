// Week 3, M10: lifecycle and retirement through the built web app (RTR-E01 to RTR-E04). It retires
// the "E2E monitor" registered by the assets scenario, which is Available by now, so no asset is
// created and the earlier asset audit counts stay as they are. It runs after every scenario that
// changes that asset.

function todayIn(timeZone) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

export async function runRetirement({ results, admin, roleClients }) {
  results.start('Lifecycle and retirement');
  const manager = roleClients.asset_manager?.client;
  const departmentManager = roleClients.department_manager?.client;
  const employee = roleClients.employee?.client;
  const settings = await admin.api('GET', '/settings');
  const today = todayIn(settings.json?.timeZone ?? 'UTC');

  const assets = await manager?.api('GET', '/assets?search=E2E%20monitor');
  const asset = assets?.json?.items?.find((item) => item.name === 'E2E monitor');
  const assetId = asset?.id ?? 'missing';
  const body = {
    reason: 'E2E end of life',
    retirementDate: today,
    disposalMethod: 'recycled',
    expectedUpdatedAt: asset?.updatedAt,
  };

  // RTR-E04: only assets.retire may retire; the refusals change nothing.
  const refusedManager = await departmentManager?.api(
    'POST',
    `/assets/${assetId}/retirement`,
    body,
  );
  const refusedEmployee = await employee?.api('POST', `/assets/${assetId}/retirement`, body);
  results.check(
    'a Department Manager and an Employee cannot retire an asset',
    refusedManager?.status === 403 && refusedEmployee?.status === 403,
    `manager ${refusedManager?.status}, employee ${refusedEmployee?.status}`,
  );

  // RTR-E01: the Asset Manager retires it; the asset page shows the retirement and lifecycle.
  const retired = await manager?.api('POST', `/assets/${assetId}/retirement`, body);
  const after = await manager?.api('GET', `/assets/${assetId}`);
  results.check(
    'the Asset Manager retires an available asset with its disposal method',
    retired?.status === 201 &&
      retired.json?.disposalMethod === 'recycled' &&
      after?.json?.status === 'retired',
    `status ${retired?.status} ${retired?.json?.code ?? ''}, asset ${after?.json?.status}`,
  );
  const lifecycle = await manager?.api('GET', `/assets/${assetId}/lifecycle`);
  results.check(
    'the lifecycle shows the asset at its retirement stage',
    lifecycle?.status === 200 &&
      lifecycle.json?.currentStage === 'retirement' &&
      lifecycle.json?.stages?.length === 9,
    `status ${lifecycle?.status} ${lifecycle?.json?.currentStage}`,
  );
  const page = await manager?.page(`/assets/${assetId}`);
  results.check(
    'the asset page shows the retirement and lifecycle cards',
    page?.status === 200 &&
      page.html.includes('E2E end of life') &&
      page.html.includes('Lifecycle stages'),
    `status ${page?.status}`,
  );

  // RTR-E02: a retired asset takes no edit, allocation or second retirement.
  const current = after?.json ?? {};
  const edit = await manager?.api('PATCH', `/assets/${assetId}`, {
    name: 'E2E renamed',
    manufacturer: current.manufacturer ?? null,
    model: current.model ?? null,
    serialNumber: current.serialNumber ?? null,
    description: current.description ?? null,
    purchaseDate: current.purchaseDate ?? null,
    purchaseCost: current.purchaseCost ?? null,
    vendor: current.vendor ?? null,
    invoiceNumber: current.invoiceNumber ?? null,
    warrantyStartDate: current.warrantyStartDate ?? null,
    warrantyEndDate: current.warrantyEndDate ?? null,
    warrantyProvider: current.warrantyProvider ?? null,
    warrantyReference: current.warrantyReference ?? null,
    amcDetails: current.amcDetails ?? null,
    locationId: current.location?.id ?? null,
    departmentId: current.department?.id ?? null,
    condition: current.condition,
    remarks: current.remarks ?? null,
    customValues: current.customValues ?? {},
    expectedUpdatedAt: current.updatedAt,
  });
  const holders = await admin.api('GET', '/employees?search=E2E-S1');
  const allocate = await manager?.api('POST', '/assignments', {
    assetId,
    employeeId: holders.json?.items?.[0]?.id,
    allocatedOn: today,
    condition: 'good',
  });
  const again = await manager?.api('POST', `/assets/${assetId}/retirement`, {
    ...body,
    expectedUpdatedAt: current.updatedAt,
  });
  results.check(
    'a retired asset cannot be edited, allocated or retired again',
    edit?.status === 409 &&
      edit.json?.code === 'ASSET_RETIRED' &&
      allocate?.status === 409 &&
      allocate.json?.code === 'ASSET_NOT_AVAILABLE' &&
      again?.status === 409 &&
      again.json?.code === 'ASSET_RETIRED',
    `edit ${edit?.json?.code}, allocate ${allocate?.json?.code}, again ${again?.json?.code}`,
  );

  // RTR-E03: the disposal is completed later.
  const record = await manager?.api('GET', `/assets/${assetId}/retirement`);
  const disposal = await manager?.api('PATCH', `/assets/${assetId}/retirement`, {
    disposalMethod: 'recycled',
    disposalDate: today,
    disposalValue: '12.50',
    expectedUpdatedAt: record?.json?.updatedAt,
  });
  results.check(
    'the disposal date and value are recorded later',
    disposal?.status === 200 &&
      disposal.json?.disposalDate === today &&
      disposal.json?.disposalValue === '12.50',
    `status ${disposal?.status} ${disposal?.json?.code ?? ''}`,
  );
}
