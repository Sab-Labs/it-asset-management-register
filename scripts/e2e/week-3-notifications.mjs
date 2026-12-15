// Week 3, M12: notifications through the built web app (NOT-E01 to NOT-E04). The earlier
// scenarios allocated, returned, transferred, repaired and retired assets, so the Employee and
// the Department Manager already have notifications for those events.

export async function runNotifications({ results, roleClients }) {
  results.start('Notifications');
  const employee = roleClients.employee?.client;
  const departmentManager = roleClients.department_manager?.client;

  // NOT-E01: each has notifications for their events, and only their own.
  const mine = await employee?.api('GET', '/notifications?pageSize=100');
  const theirs = await departmentManager?.api('GET', '/notifications?pageSize=100');
  const mineItems = mine?.json?.items ?? [];
  const theirItems = theirs?.json?.items ?? [];
  results.check(
    'the Employee and the Department Manager have notifications for the earlier events',
    mine?.status === 200 &&
      theirs?.status === 200 &&
      mineItems.some((item) => item.type === 'asset_allocated') &&
      theirItems.length > 0 &&
      !mineItems.some((item) => theirItems.some((other) => other.id === item.id)),
    `employee ${mine?.status} (${mineItems.length}), manager ${theirs?.status} (${theirItems.length})`,
  );

  // NOT-E03: another user's notification is not found, and stays unread.
  const target = mineItems.find((item) => item.readAt === null);
  const foreign = await departmentManager?.api('PATCH', `/notifications/${target?.id}/read`);
  results.check(
    "a Department Manager cannot mark the Employee's notification read",
    foreign?.status === 404,
    `status ${foreign?.status}`,
  );

  // NOT-E02: one, then all, read; the unread count drops to 0.
  const before = await employee?.api('GET', '/notifications/unread-count');
  const one = await employee?.api('PATCH', `/notifications/${target?.id}/read`);
  const after = await employee?.api('GET', '/notifications/unread-count');
  const all = await employee?.api('PATCH', '/notifications/read-all');
  const none = await employee?.api('GET', '/notifications/unread-count');
  results.check(
    'the Employee marks one and then all read, and the unread count drops to 0',
    one?.status === 200 &&
      one.json?.readAt !== null &&
      after?.json?.count === before?.json?.count - 1 &&
      all?.status === 200 &&
      all.json?.count === after?.json?.count &&
      none?.json?.count === 0,
    `before ${before?.json?.count}, after ${after?.json?.count}, all ${all?.json?.count}, now ${none?.json?.count}`,
  );

  // NOT-E04: the page and the badge render.
  const page = await departmentManager?.page('/notifications');
  results.check(
    'the notifications page lists them, with the unread badge in the navigation',
    page?.status === 200 &&
      page.html.includes('Mark all read') &&
      // The link's accessible name carries the count, as aria-label="Notifications (N unread)".
      /aria-label="Notifications \(\d+ unread\)"/.test(page.html),
    `status ${page?.status}`,
  );
}
