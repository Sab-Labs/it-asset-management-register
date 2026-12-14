// Week 3, M8: warranty and AMC through the built web app (WAR-E01 to WAR-E04). It edits the
// "E2E monitor" registered by the assets scenario, so no asset is created and the asset audit
// counts stay as they are. The week-1 IT Support user was deactivated there, so a second one
// is created here.

import { Client, strongPassword } from './lib.mjs';

function todayIn(timeZone) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

function addDays(date, days) {
  const value = new Date(`${date}T00:00:00Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

const EDITABLE = [
  'name',
  'manufacturer',
  'model',
  'serialNumber',
  'description',
  'purchaseDate',
  'purchaseCost',
  'vendor',
  'invoiceNumber',
  'amcDetails',
  'condition',
  'remarks',
  'customValues',
];

async function signInNew(admin, email, roleCode) {
  const temporary = strongPassword();
  await admin.api('POST', '/users', { email, temporaryPassword: temporary, roleCodes: [roleCode] });
  const client = new Client();
  await client.signIn(email, temporary);
  await client.api('POST', '/auth/change-password', {
    currentPassword: temporary,
    newPassword: strongPassword(),
  });
  return client;
}

export async function runWarranty({ results, admin, roleClients }) {
  results.start('Warranty and AMC');
  const manager = roleClients.asset_manager?.client;
  const departmentManager = roleClients.department_manager?.client;
  const employee = roleClients.employee?.client;
  const itSupport = await signInNew(admin, 'e2e-it-support-2@example.test', 'it_support');
  const settings = await admin.api('GET', '/settings');
  const today = todayIn(settings.json?.timeZone ?? 'UTC');
  const days = settings.json?.warrantyReminderDays ?? [];
  const reminder = [0, ...days].filter((day) => day >= 20).sort((a, b) => a - b)[0] ?? null;

  const assets = await manager?.api('GET', '/assets?search=E2E%20monitor');
  const asset = assets?.json?.items?.find((item) => item.name === 'E2E monitor');
  const assetId = asset?.id ?? 'missing';

  // WAR-E01: a warranty ending in 20 days, with its provider and reference.
  const edited = await manager?.api('PATCH', `/assets/${assetId}`, {
    ...Object.fromEntries(EDITABLE.map((key) => [key, asset?.[key] ?? null])),
    locationId: asset?.location?.id ?? null,
    departmentId: asset?.department?.id ?? null,
    warrantyStartDate: addDays(today, -345),
    warrantyEndDate: addDays(today, 20),
    warrantyProvider: 'E2E Warranty Ltd',
    warrantyReference: 'E2E-W-1',
    expectedUpdatedAt: asset?.updatedAt,
  });
  results.check(
    'an Asset Manager records the warranty provider, reference and dates',
    edited?.status === 200 &&
      edited.json?.warrantyProvider === 'E2E Warranty Ltd' &&
      edited.json?.warrantyReference === 'E2E-W-1',
    `status ${edited?.status} ${edited?.json?.code ?? ''}`,
  );

  const expiring = await manager?.api('GET', '/warranties/expiring?state=expiring&pageSize=100');
  const listed = expiring?.json?.items?.find((item) => item.asset?.id === assetId);
  results.check(
    'the warranty appears under "expiring" with 20 days left and its reminder interval',
    expiring?.status === 200 &&
      listed?.expiry?.state === 'expiring' &&
      listed.expiry.daysLeft === 20 &&
      listed.expiry.reminderDay === reminder,
    `status ${expiring?.status}, item ${JSON.stringify(listed?.expiry ?? null)}`,
  );

  // WAR-E02: one AMC contract ending in 10 days; an overlapping one is refused.
  const contract = {
    vendor: 'E2E AMC Co',
    contractReference: 'E2E-AMC-1',
    startDate: addDays(today, -300),
    endDate: addDays(today, 10),
    cost: '450.00',
  };
  const created = await manager?.api('POST', `/assets/${assetId}/amc-contracts`, contract);
  results.check(
    'an Asset Manager adds an AMC contract',
    created?.status === 201 && created.json?.expiry?.daysLeft === 10,
    `status ${created?.status} ${created?.json?.code ?? ''}`,
  );
  const overlap = await manager?.api('POST', `/assets/${assetId}/amc-contracts`, {
    ...contract,
    contractReference: 'E2E-AMC-2',
    startDate: addDays(today, 5),
    endDate: addDays(today, 200),
  });
  results.check(
    'an overlapping AMC contract is refused',
    overlap?.status === 409 && overlap.json?.code === 'AMC_OVERLAP',
    `status ${overlap?.status} ${overlap?.json?.code ?? ''}`,
  );
  const due = await manager?.api('GET', '/amc/expiring?state=due&pageSize=100');
  results.check(
    'the contract appears under AMC renewals due',
    due?.status === 200 && due.json?.items?.some((item) => item.id === created?.json?.id) === true,
    `status ${due?.status}`,
  );

  // WAR-E03: IT Support reads the views; a Department Manager and an Employee cannot.
  const itRead = await itSupport.api('GET', '/amc/expiring?state=due');
  const itWrite = await itSupport.api('POST', `/assets/${assetId}/amc-contracts`, {
    ...contract,
    contractReference: 'E2E-AMC-IT',
    startDate: addDays(today, 400),
    endDate: addDays(today, 500),
  });
  results.check(
    'IT Support reads the warranty views but cannot add contracts',
    itRead.status === 200 && itWrite.status === 403,
    `read ${itRead.status}, write ${itWrite.status}`,
  );
  const refused = await Promise.all([
    departmentManager?.api('GET', '/warranties/expiring'),
    employee?.api('GET', '/warranties/expiring'),
    departmentManager?.api('GET', '/amc/expiring'),
    employee?.api('GET', `/assets/${assetId}/warranty`),
  ]);
  results.check(
    'a Department Manager and an Employee cannot read the warranty views',
    refused.every((response) => response?.status === 403),
    refused.map((response) => response?.status).join(', '),
  );

  // WAR-E04: the page renders for the admin and names the asset.
  const page = await admin.page('/warranty');
  results.check(
    'the warranty page lists the expiring asset',
    page.status === 200 && page.html.includes(asset?.assetTag ?? 'missing-tag'),
    `status ${page.status}`,
  );
}
