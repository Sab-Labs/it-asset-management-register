// Week 3, M11: depreciation through the built web app (DPR-E01 to DPR-E04). It uses the
// "E2E allocated monitor" from the allocation scenario, so no asset is created and the earlier
// asset audit counts stay as they are. The monitor has no cost or purchase date yet, so the
// Asset Manager records them first with an ordinary asset edit.

const COST = '1200.00';
const PURCHASE_DATE = '2025-01-15';

function editBody(current, changes) {
  return {
    name: current.name,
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
    ...changes,
  };
}

export async function runDepreciation({ results, roleClients }) {
  results.start('Depreciation');
  const manager = roleClients.asset_manager?.client;
  const departmentManager = roleClients.department_manager?.client;

  const assets = await manager?.api('GET', '/assets?search=E2E%20allocated%20monitor');
  const found = assets?.json?.items?.find((item) => item.name === 'E2E allocated monitor');
  const assetId = found?.id ?? 'missing';
  const edited = await manager?.api(
    'PATCH',
    `/assets/${assetId}`,
    editBody(found ?? {}, { purchaseDate: PURCHASE_DATE, purchaseCost: COST }),
  );
  results.check(
    'the Asset Manager records the cost and purchase date of the allocated monitor',
    edited?.status === 200 && edited.json?.purchaseCost === COST,
    `status ${edited?.status} ${edited?.json?.code ?? ''}`,
  );
  const version = edited?.json?.updatedAt;

  // DPR-E03: depreciation is for the Super Admin and Asset Manager only.
  const managerRead = await departmentManager?.api('GET', `/assets/${assetId}/depreciation`);
  const managerSet = await departmentManager?.api('PATCH', `/assets/${assetId}/depreciation`, {
    usefulLifeYears: 3,
    residualValue: null,
    expectedUpdatedAt: version,
  });
  results.check(
    'a Department Manager can neither read nor set depreciation',
    managerRead?.status === 403 && managerSet?.status === 403,
    `read ${managerRead?.status}, set ${managerSet?.status}`,
  );

  // DPR-E02: BR-38, the residual may not exceed the cost.
  const above = await manager?.api('PATCH', `/assets/${assetId}/depreciation`, {
    usefulLifeYears: 5,
    residualValue: '1200.01',
    expectedUpdatedAt: version,
  });
  results.check(
    'a residual value above the cost is refused',
    above?.status === 400 && above.json?.code === 'INVALID_RESIDUAL_VALUE',
    `status ${above?.status} ${above?.json?.code ?? ''}`,
  );

  // DPR-E01: the settings are stored and the straight-line figures follow.
  const set = await manager?.api('PATCH', `/assets/${assetId}/depreciation`, {
    usefulLifeYears: 5,
    residualValue: '200.00',
    expectedUpdatedAt: version,
  });
  const figures = await manager?.api('GET', `/assets/${assetId}/depreciation`);
  const body = figures?.json ?? {};
  const months = Math.min(Number(body.monthsElapsed), 60);
  const expectedAccumulated = (Math.round((100000 * months) / 60) / 100).toFixed(2);
  results.check(
    'the Asset Manager sets a 5-year life and residual, and the figures are straight-line',
    set?.status === 200 &&
      figures?.status === 200 &&
      body.configured === true &&
      body.annualDepreciation === '200.00' &&
      body.accumulatedDepreciation === expectedAccumulated &&
      (1200 - Number(expectedAccumulated)).toFixed(2) === body.bookValue &&
      body.schedule?.length === 5,
    `set ${set?.status} ${set?.json?.code ?? ''}, months ${body.monthsElapsed}, book ${body.bookValue}`,
  );
  const page = await manager?.page(`/assets/${assetId}`);
  results.check(
    'the asset page shows the depreciation card and schedule',
    page?.status === 200 && page.html.includes('Depreciation schedule'),
    `status ${page?.status}`,
  );
}
