// Week 2, M2a: the asset register through the built web app (AST-E01 to AST-E03).
// The audit check (AST-E04) runs with the other audit-row checks in run.mjs.

export async function runAssets({ results, admin, roleClients }) {
  results.start('Asset register');
  const manager = roleClients.asset_manager?.client;
  const employee = roleClients.employee?.client;

  const categories = await admin.api('GET', '/asset-categories?search=MONITOR');
  const monitor = categories.json?.items?.find((item) => item.code === 'MONITOR');
  results.check('the default Monitor category exists', monitor !== undefined);

  const created = await manager?.api('POST', '/assets', {
    name: 'E2E monitor',
    categoryId: monitor?.id,
    condition: 'new',
    serialNumber: 'E2E-SN-0001',
    purchaseCost: '199.99',
    purchaseDate: '2026-12-01',
  });
  const asset = created?.json ?? {};
  results.check(
    'an Asset Manager registers an asset and gets a generated tag',
    created?.status === 201 && /^E2E-MONITOR-0{5}1$/.test(asset.assetTag ?? ''),
    `status ${created?.status} ${asset.code ?? asset.assetTag ?? ''}`,
  );

  const list = await manager?.page('/assets');
  results.check(
    'the register page lists the asset',
    list?.status === 200 && list.html.includes(asset.assetTag ?? 'missing-tag'),
    `status ${list?.status}`,
  );

  const detail = await manager?.page(`/assets/${asset.id}`);
  results.check(
    'the asset page shows its details',
    detail?.status === 200 && detail.html.includes('E2E-SN-0001'),
    `status ${detail?.status}`,
  );

  const refusedApi = await employee?.api('GET', '/assets');
  const refusedPage = await employee?.page('/assets');
  results.check(
    'an Employee cannot read the register',
    refusedApi?.status === 403 &&
      refusedPage?.status === 200 &&
      !refusedPage.html.includes(asset.assetTag ?? 'missing-tag'),
    `api ${refusedApi?.status}, page ${refusedPage?.status}`,
  );

  const lost = await manager?.api('PATCH', `/assets/${asset.id}/status`, {
    status: 'lost',
    reason: 'E2E: misplaced',
    expectedUpdatedAt: asset.updatedAt,
  });
  const found = await manager?.api('PATCH', `/assets/${asset.id}/status`, {
    status: 'available',
    reason: 'E2E: found again',
    expectedUpdatedAt: lost?.json?.updatedAt,
  });
  const history = await manager?.api('GET', `/assets/${asset.id}/history`);
  results.check(
    'the asset is marked lost, then found, and the history shows both',
    lost?.status === 200 &&
      found?.status === 200 &&
      Array.isArray(history?.json) &&
      history.json.length === 3 &&
      history.json[0]?.reason === 'E2E: found again',
    `lost ${lost?.status}, found ${found?.status}, history ${history?.json?.length}`,
  );
}
