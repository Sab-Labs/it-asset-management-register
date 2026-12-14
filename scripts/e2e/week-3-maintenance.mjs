// Week 3, M9: maintenance and repair through the built web app (MNR-E01 to MNR-E04). It continues
// from the transfers scenario, in which the Department Manager came to hold the "E2E allocated
// monitor". The week-1 IT Support user was deactivated, so a technician is created here.

import { Client, strongPassword } from './lib.mjs';

function todayIn(timeZone) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

async function technician(admin, email) {
  const temporary = strongPassword();
  const created = await admin.api('POST', '/users', {
    email,
    temporaryPassword: temporary,
    roleCodes: ['it_support'],
  });
  const client = new Client();
  await client.signIn(email, temporary);
  await client.api('POST', '/auth/change-password', {
    currentPassword: temporary,
    newPassword: strongPassword(),
  });
  return { client, userId: created.json?.id };
}

export async function runMaintenance({ results, admin, roleClients }) {
  results.start('Maintenance and repair');
  const manager = roleClients.asset_manager?.client;
  const departmentManager = roleClients.department_manager?.client;
  const employee = roleClients.employee?.client;
  const tech = await technician(admin, 'e2e-it-support-3@example.test');
  const settings = await admin.api('GET', '/settings');
  const today = todayIn(settings.json?.timeZone ?? 'UTC');

  const assets = await manager?.api('GET', '/assets?search=E2E%20allocated%20monitor');
  const asset = assets?.json?.items?.find((item) => item.name === 'E2E allocated monitor');
  const assetId = asset?.id ?? 'missing';
  const assignmentId = asset?.currentAssignment?.id ?? 'missing';

  // MNR-E01: the holder reports a problem; someone who does not hold the asset cannot (MNT-1).
  const stranger = await employee?.api('POST', '/maintenance-requests', {
    assetId,
    issueDescription: 'E2E not my asset',
    priority: 'low',
  });
  results.check(
    'an Employee cannot report a problem with an asset they do not hold',
    stranger?.status === 404,
    `status ${stranger?.status}`,
  );
  const raised = await departmentManager?.api('POST', '/maintenance-requests', {
    assetId,
    issueDescription: 'E2E screen flickers',
    priority: 'high',
  });
  const ticketId = raised?.json?.id ?? 'missing';
  results.check(
    'the holder reports a problem and the request is Open',
    raised?.status === 201 && raised.json?.status === 'open',
    `status ${raised?.status} ${raised?.json?.code ?? ''}`,
  );
  const duplicate = await departmentManager?.api('POST', '/maintenance-requests', {
    assetId,
    issueDescription: 'E2E again',
    priority: 'low',
  });
  results.check(
    'a second open request for the same asset is refused (MNT-4)',
    duplicate?.status === 409 && duplicate.json?.code === 'MAINTENANCE_OPEN',
    `status ${duplicate?.status} ${duplicate?.json?.code ?? ''}`,
  );

  // MNR-E02: the Asset Manager assigns; only the assigned technician works the ticket (MNT-5).
  const technicians = await manager?.api('GET', '/maintenance-requests/technicians');
  const listed = technicians?.json?.some?.((item) => item.id === tech.userId) === true;
  const assigned = await manager?.api('POST', `/maintenance-requests/${ticketId}/assign`, {
    technicianId: tech.userId,
  });
  const managerStart = await departmentManager?.api(
    'POST',
    `/maintenance-requests/${ticketId}/start`,
  );
  results.check(
    'the technician is offered and assigned, and the requester cannot start work',
    listed && assigned?.status === 200 && managerStart?.status === 403,
    `listed ${listed}, assign ${assigned?.status}, requester start ${managerStart?.status}`,
  );

  const started = await tech.client.api('POST', `/maintenance-requests/${ticketId}/start`);
  const inRepair = await manager?.api('GET', `/assets/${assetId}`);
  results.check(
    'starting work moves the asset to Maintenance and keeps the allocation open (FUN-18)',
    started?.status === 200 &&
      started.json?.status === 'in_progress' &&
      inRepair?.json?.status === 'maintenance' &&
      inRepair.json?.currentAssignment?.id === assignmentId,
    `start ${started?.status} ${started?.json?.code ?? ''}, asset ${inRepair?.json?.status}`,
  );

  // MNR-E03: other workflows cannot overwrite the Maintenance status (MNT-3).
  const returned = await manager?.api('POST', '/returns', {
    assignmentId,
    returnedOn: today,
    condition: 'fair',
  });
  results.check(
    'a return during repair is refused',
    returned?.status === 409 && returned.json?.code === 'MAINTENANCE_IN_PROGRESS',
    `status ${returned?.status} ${returned?.json?.code ?? ''}`,
  );

  const paused = await tech.client.api('POST', `/maintenance-requests/${ticketId}/pause`, {
    note: 'E2E waiting for a panel',
  });
  const resumed = await tech.client.api('POST', `/maintenance-requests/${ticketId}/resume`);
  const completed = await tech.client.api('POST', `/maintenance-requests/${ticketId}/complete`, {
    completionDate: today,
    resolutionNotes: 'E2E replaced the panel',
    repairCost: '80.00',
    serviceProvider: 'E2E Repairs',
    condition: 'good',
  });
  const restored = await manager?.api('GET', `/assets/${assetId}`);
  results.check(
    'pause, resume and complete restore the asset to the holder with its new condition',
    paused?.json?.status === 'pending_parts' &&
      resumed?.json?.status === 'in_progress' &&
      completed?.status === 200 &&
      completed.json?.status === 'completed' &&
      restored?.json?.status === 'assigned' &&
      restored.json?.condition === 'good' &&
      restored.json?.currentAssignment?.id === assignmentId,
    `pause ${paused?.status}, resume ${resumed?.status}, complete ${completed?.status} ${completed?.json?.code ?? ''}, asset ${restored?.json?.status}`,
  );

  const history = await departmentManager?.api('GET', `/maintenance-requests/${ticketId}/history`);
  results.check(
    'the history records every step',
    history?.status === 200 && history.json?.length === 6,
    `status ${history?.status}, entries ${history?.json?.length}`,
  );

  // MNR-E04: pages and scope.
  const queue = await tech.client.page('/maintenance');
  const record = await departmentManager?.page(`/maintenance/${ticketId}`);
  const mine = await departmentManager?.page('/my-assets');
  results.check(
    'the queue, the ticket page and My maintenance requests render',
    queue?.status === 200 &&
      queue.html.includes(asset?.assetTag ?? 'missing') &&
      record?.status === 200 &&
      record.html.includes('Maintenance request') &&
      mine?.status === 200 &&
      mine.html.includes('My maintenance requests'),
    `queue ${queue?.status}, record ${record?.status}, my assets ${mine?.status}`,
  );
  const refused = await employee?.api('GET', '/maintenance-requests');
  const hidden = await employee?.api('GET', `/maintenance-requests/${ticketId}`);
  results.check(
    'an Employee cannot list the queue or read someone else’s ticket',
    refused?.status === 403 && hidden?.status === 404,
    `list ${refused?.status}, read ${hidden?.status}`,
  );
}
