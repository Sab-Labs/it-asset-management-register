// Week 4, M13: the dashboard through the built web app (DSH-E01 to DSH-E03). The earlier
// scenarios registered, allocated, repaired and retired assets, so every role has figures.

async function listTotal(client, query) {
  const response = await client?.api('GET', `/assets?pageSize=1${query}`);
  return response?.status === 200 ? response.json?.totalItems : undefined;
}

export async function runDashboard({ results, roleClients }) {
  results.start('Dashboard');
  const manager = roleClients.asset_manager?.client;
  const departmentManager = roleClients.department_manager?.client;
  const employee = roleClients.employee?.client;

  // DSH-E01: the Asset Manager's figures equal the asset list, status by status.
  const managers = await manager?.api('GET', '/dashboard');
  const overview = managers?.json?.statusOverview ?? [];
  const mismatches = [];
  for (const row of overview) {
    const listed = await listTotal(manager, `&status=${row.status}`);
    if (listed !== row.count) mismatches.push(`${row.status} ${row.count}≠${listed}`);
  }
  const listedTotal = await listTotal(manager, '');
  results.check(
    "the Asset Manager's dashboard matches the asset list for every status",
    managers?.status === 200 &&
      managers.json?.scope === 'organization' &&
      overview.length === 7 &&
      managers.json?.summary?.total === listedTotal &&
      managers.json?.procurement?.costIncluded === true &&
      mismatches.length === 0,
    `status ${managers?.status}, total ${managers?.json?.summary?.total}/${listedTotal} ${mismatches.join(', ')}`,
  );

  // DSH-E02: narrower scopes count what those callers can list, and show no cost.
  for (const [label, client, scope] of [
    ['Department Manager', departmentManager, 'department'],
    ['Employee', employee, 'own'],
  ]) {
    const view = await client?.api('GET', '/dashboard');
    const listed = await listTotal(client, '');
    const months = view?.json?.procurement?.months ?? [];
    results.check(
      `the ${label}'s dashboard counts only their scope and shows no cost`,
      view?.status === 200 &&
        view.json?.scope === scope &&
        view.json?.summary?.total === listed &&
        view.json?.summary?.total < managers?.json?.summary?.total &&
        view.json?.procurement?.costIncluded === false &&
        months.length === 12 &&
        months.every((month) => month.totalCost === null),
      `status ${view?.status}, scope ${view?.json?.scope}, total ${view?.json?.summary?.total}/${listed}`,
    );
  }

  // DSH-E03: the home page renders the figures.
  const managerPage = await manager?.page('/');
  results.check(
    'the home page shows the Asset Manager the organization-wide dashboard',
    managerPage?.status === 200 &&
      managerPage.html.includes('Figures for the whole organization.') &&
      managerPage.html.includes('Total assets') &&
      managerPage.html.includes('aria-label="Assets by status"') &&
      managerPage.html.includes('Purchase cost per month'),
    `status ${managerPage?.status}`,
  );
  const employeePage = await employee?.page('/');
  results.check(
    'the home page shows the Employee their own figures without cost',
    employeePage?.status === 200 &&
      employeePage.html.includes('Figures for the assets you hold.') &&
      !employeePage.html.includes('Purchase cost per month'),
    `status ${employeePage?.status}`,
  );
}
