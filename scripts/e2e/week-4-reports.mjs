// Week 4, M14a: reports through the built web app (RPT-E01 to RPT-E07). Earlier scenarios
// registered, allocated, repaired and retired assets, so the reports have rows.
import { Client, strongPassword } from './lib.mjs';

/** A fresh user for this scenario; each step's status is kept so a failure says where it broke. */
async function signInNew(admin, email, roleCode) {
  const temporary = strongPassword();
  const created = await admin.api('POST', '/users', {
    email,
    temporaryPassword: temporary,
    roleCodes: [roleCode],
  });
  const client = new Client();
  const signedIn = await client.signIn(email, temporary);
  const changed = await client.api('POST', '/auth/change-password', {
    currentPassword: temporary,
    newPassword: strongPassword(),
  });
  const steps = `create ${created.status}, sign-in ${signedIn.status}, change ${changed.status}`;
  return { client, steps };
}

async function total(client, path) {
  const response = await client?.api('GET', path);
  return response?.status === 200 ? response.json?.totalItems : undefined;
}

export async function runReports({ results, admin, roleClients }) {
  results.start('Reports');
  const manager = roleClients.asset_manager?.client;
  const departmentManager = roleClients.department_manager?.client;
  const employee = roleClients.employee?.client;
  const { client: technician, steps } = await signInNew(
    admin,
    'e2e-reports-technician@example.test',
    'it_support',
  );

  // RPT-E01: the Asset Manager runs all 14, and the register matches the asset list.
  const managers = await manager?.api('GET', '/reports');
  const register = await total(manager, '/reports/asset-register?pageSize=1');
  const listed = await total(manager, '/assets?pageSize=1');
  results.check(
    'the Asset Manager may run all 14 reports, and the register matches the asset list',
    managers?.status === 200 && managers.json?.length === 14 && register === listed,
    `status ${managers?.status}, ${managers?.json?.length} reports, register ${register}/${listed}`,
  );

  // RPT-E02: a Department Manager's register covers only what they can list.
  const departmentRegister = await total(departmentManager, '/reports/asset-register?pageSize=1');
  const departmentListed = await total(departmentManager, '/assets?pageSize=1');
  results.check(
    "the Department Manager's register covers only their department's assets",
    departmentRegister === departmentListed && departmentRegister < register,
    `register ${departmentRegister}/${departmentListed}, organization ${register}`,
  );

  // RPT-E03 and RPT-E04: IT Support runs the maintenance history only; Employees none.
  const technicians = await technician.api('GET', '/reports');
  const maintenance = await total(technician, '/reports/maintenance-history?pageSize=1');
  const refused = await technician.api('GET', '/reports/asset-register');
  results.check(
    'IT Support may run the maintenance history only',
    technicians.status === 200 &&
      technicians.json?.length === 1 &&
      technicians.json?.[0]?.id === 'maintenance-history' &&
      maintenance >= 1 &&
      refused.status === 403,
    `${steps}; status ${technicians.status}, ${maintenance} rows, register ${refused.status}`,
  );
  const employees = await employee?.api('GET', '/reports');
  results.check(
    'an Employee may run no report',
    employees?.status === 403,
    `status ${employees?.status}`,
  );

  // RPT-E05: CSV and Excel downloads of the same rows.
  const csv = await manager?.api('GET', '/reports/asset-register/export?format=csv');
  const lines = csv?.text?.split('\r\n') ?? [];
  results.check(
    'the register downloads as CSV, one line per asset',
    csv?.status === 200 &&
      csv.headers.get('content-type')?.startsWith('text/csv') === true &&
      /^attachment; filename="asset-register-\d{4}-\d{2}-\d{2}\.csv"$/.test(
        csv.headers.get('content-disposition') ?? '',
      ) &&
      // fetch's text() drops the byte-order mark; the integration test checks it.
      lines[0]?.replace(/^\uFEFF/, '').startsWith('Asset tag,Name,') === true &&
      lines.length === register + 2,
    `status ${csv?.status}, ${csv?.headers.get('content-disposition')}, ${lines.length} lines for ${register} assets`,
  );
  const xlsx = await manager?.api('GET', '/reports/asset-register/export?format=xlsx');
  results.check(
    'the register downloads as an Excel workbook',
    xlsx?.status === 200 &&
      xlsx.headers.get('content-type') ===
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' &&
      xlsx.text.startsWith('PK'),
    `status ${xlsx?.status}`,
  );

  // RPT-E06: bad requests are refused, and leave no audit row.
  const reversed = await manager?.api(
    'GET',
    '/reports/asset-register/export?format=csv&dateFrom=2026-02-01&dateTo=2026-01-01',
  );
  const unknown = await manager?.api('GET', '/reports/not-a-report');
  results.check(
    'a reversed date range and an unknown report are refused',
    reversed?.status === 400 &&
      reversed.json?.code === 'INVALID_DATE_RANGE' &&
      unknown?.status === 404,
    `reversed ${reversed?.status} ${reversed?.json?.code}, unknown ${unknown?.status}`,
  );

  // RPT-E07: the pages render, and a report the user may not run is not found.
  const list = await manager?.page('/reports');
  const view = await manager?.page('/reports/asset-register');
  results.check(
    'the reports pages show the Asset Manager the register with its downloads',
    list?.status === 200 &&
      list.html.includes('Complete asset register') &&
      view?.status === 200 &&
      view.html.includes('Download Excel') &&
      view.html.includes('format=xlsx'),
    `list ${list?.status} ${list?.html.includes('Complete asset register')}, view ${view?.status} ${view?.html.includes('Download Excel')} ${view?.html.includes('format=xlsx')}`,
  );
  const hidden = await technician.page('/reports/asset-register');
  results.check(
    'a report IT Support may not run is not found on the web',
    hidden.status === 404,
    `status ${hidden.status}`,
  );
}
