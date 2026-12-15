// Week 4, M14b: the Super Admin audit log viewer through the built web app (AUD-E01 to AUD-E03).
// Earlier scenarios wrote audit rows, including the two report downloads from M14a.
import { Client } from './lib.mjs';

export async function runAuditLog({ results, admin, roleClients }) {
  results.start('Audit log');

  // AUD-E01: the Super Admin finds the report downloads; reading writes no row of its own.
  const before = await admin.api('GET', '/audit-logs?pageSize=1');
  const exports = await admin.api(
    'GET',
    '/audit-logs?action=report.export&outcome=success&pageSize=10',
  );
  const after = await admin.api('GET', '/audit-logs?pageSize=1');
  const first = exports.json?.items?.[0];
  results.check(
    'the Super Admin finds both report downloads, newest first, and reading is not audited',
    before.status === 200 &&
      exports.status === 200 &&
      exports.json?.totalItems === 2 &&
      exports.json.items.every(
        (row) => row.action === 'report.export' && row.outcome === 'success',
      ) &&
      exports.json.items[0].createdAt >= exports.json.items[1].createdAt &&
      after.json?.totalItems === before.json?.totalItems,
    `status ${before.status}/${exports.status}, ${exports.json?.totalItems} rows, total ${before.json?.totalItems} then ${after.json?.totalItems}`,
  );
  const one = first === undefined ? undefined : await admin.api('GET', `/audit-logs/${first.id}`);
  results.check(
    'one entry reads back with its actor and details, and never a password hash or token',
    one?.status === 200 &&
      one.json?.id === first?.id &&
      Object.keys(one.json?.actor ?? {})
        .sort()
        .join(',') === 'email,id' &&
      one.json?.metadata?.format !== undefined &&
      !/passwordHash|tokenVersion|refresh/i.test(one.text ?? ''),
    `status ${one?.status}`,
  );
  const refusedFilter = await admin.api('GET', '/audit-logs?action=Report.Export');
  const missing = await admin.api('GET', '/audit-logs/00000000-0000-4000-8000-000000000000');
  results.check(
    'a malformed filter is refused and an unknown entry is not found',
    refusedFilter.status === 400 && missing.status === 404,
    `filter ${refusedFilter.status}, unknown ${missing.status}`,
  );

  // AUD-E02: nobody else may read it, and there is no way to change it.
  const statuses = [];
  for (const role of ['asset_manager', 'department_manager', 'employee']) {
    const response = await roleClients[role]?.client?.api('GET', '/audit-logs');
    statuses.push(`${role} ${response?.status}`);
  }
  const anonymous = await new Client().api('GET', '/audit-logs');
  const removed =
    first === undefined ? undefined : await admin.api('DELETE', `/audit-logs/${first.id}`);
  results.check(
    'only the Super Admin may read the audit log, and it has no delete route',
    statuses.every((entry) => entry.endsWith(' 403')) &&
      anonymous.status === 401 &&
      removed?.status === 404,
    `${statuses.join(', ')}, anonymous ${anonymous.status}, delete ${removed?.status}`,
  );

  // AUD-E03: the pages render for the Super Admin and deny anyone else.
  const list = await admin.page('/audit-log?action=report.export');
  const entry = first === undefined ? undefined : await admin.page(`/audit-log/${first.id}`);
  const denied = await roleClients.asset_manager?.client?.page('/audit-log');
  results.check(
    'the audit log pages render for the Super Admin and deny the Asset Manager',
    list.status === 200 &&
      list.html.includes('Audit log entries') &&
      entry?.status === 200 &&
      entry.html.includes('report.export') &&
      denied?.status === 200 &&
      denied.html.includes('You do not have access to this page'),
    `list ${list.status}, entry ${entry?.status}, asset manager ${denied?.status}`,
  );
}
