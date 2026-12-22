import {
  expiryReminder,
  JOB_HOUR,
  notificationText,
  recipientsWithoutActor,
  shouldRunExpiryJob,
} from './notification-rules';

const ASSET = { assetTag: 'AST-MONITOR-000001', name: 'Synthetic monitor' };

describe('recipientsWithoutActor (NOT-U01)', () => {
  it('keeps each recipient once and never the actor', () => {
    expect(recipientsWithoutActor(['u-2', 'u-1', 'u-3', 'u-2', 'u-1'], 'u-1')).toEqual([
      'u-2',
      'u-3',
    ]);
    expect(recipientsWithoutActor([], undefined)).toEqual([]);
    expect(recipientsWithoutActor(['u-1'], undefined)).toEqual(['u-1']);
  });
});

describe('notificationText (NOT-U02, T128)', () => {
  it.each([
    ['ASSET_ALLOCATED', 'Asset allocated', 'AST-MONITOR-000001 (Synthetic monitor) was allocated.'],
    [
      'ASSET_RETURNED',
      'Asset returned',
      'AST-MONITOR-000001 (Synthetic monitor) was returned and awaits inspection.',
    ],
    [
      'ASSET_TRANSFERRED',
      'Transfer requested',
      'A transfer of AST-MONITOR-000001 (Synthetic monitor) was requested.',
    ],
    [
      'MAINTENANCE_CREATED',
      'Maintenance requested',
      'A maintenance request was raised for AST-MONITOR-000001 (Synthetic monitor).',
    ],
    [
      'MAINTENANCE_COMPLETED',
      'Maintenance completed',
      'Maintenance of AST-MONITOR-000001 (Synthetic monitor) is complete.',
    ],
    ['ASSET_RETIRED', 'Asset retired', 'AST-MONITOR-000001 (Synthetic monitor) was retired.'],
  ] as const)('%s', (type, title, message) => {
    expect(notificationText({ type, asset: ASSET })).toEqual({ title, message });
  });

  it('words expiry reminders by the days left', () => {
    expect(
      notificationText({
        type: 'WARRANTY_EXPIRY',
        asset: ASSET,
        endDate: '2027-01-15',
        reminderDay: 30,
      }),
    ).toEqual({
      title: 'Warranty expiring',
      message:
        'The warranty of AST-MONITOR-000001 (Synthetic monitor) ends on 2027-01-15 (30-day reminder).',
    });
    expect(
      notificationText({ type: 'AMC_EXPIRY', asset: ASSET, endDate: '2027-01-15', reminderDay: 0 }),
    ).toEqual({
      title: 'AMC contract expiring',
      message: 'The AMC contract of AST-MONITOR-000001 (Synthetic monitor) ends today, 2027-01-15.',
    });
  });

  it('words licence reminders without an asset, within the column', () => {
    const text = (name: string, reminderDay: number): unknown =>
      notificationText({ type: 'LICENSE_EXPIRY', name, endDate: '2027-01-20', reminderDay });

    expect(text('Office Suite', 30)).toEqual({
      title: 'Licence expiring',
      message: 'The licence Office Suite ends on 2027-01-20 (30-day reminder).',
    });
    expect(text('Office Suite', 0)).toMatchObject({
      message: 'The licence Office Suite ends today, 2027-01-20.',
    });
    expect(text('N'.repeat(200), 30)).toMatchObject({
      message: `The licence ${'N'.repeat(79)}… ends on 2027-01-20 (30-day reminder).`,
    });
  });

  it('keeps the message within its column, however long the asset name', () => {
    const text = notificationText({
      type: 'ASSET_ALLOCATED',
      asset: { assetTag: 'AST-X-000001', name: 'N'.repeat(400) },
    });
    expect(text.message.length).toBeLessThanOrEqual(300);
    expect(text.message.endsWith('…) was allocated.')).toBe(true);
  });
});

describe('expiryReminder (NOT-U03, BR-27)', () => {
  it.each([
    [120, null],
    [90, 90],
    [45, 60],
    [30, 30],
    [1, 30],
    [0, 0],
    [-1, null],
  ])('with %i days left gives %s', (daysLeft, reminder) => {
    const end = new Date(Date.UTC(2027, 0, 1) + daysLeft * 86_400_000).toISOString().slice(0, 10);
    expect(expiryReminder(end, '2027-01-01', [90, 60, 30, 0])).toBe(reminder);
  });
});

describe('shouldRunExpiryJob (NOT-U04)', () => {
  it('runs once a day from the job hour', () => {
    expect(JOB_HOUR).toBe(6);
    expect(shouldRunExpiryJob({ date: '2026-12-15', hour: 5 }, null)).toBe(false);
    expect(shouldRunExpiryJob({ date: '2026-12-15', hour: 6 }, null)).toBe(true);
    expect(shouldRunExpiryJob({ date: '2026-12-15', hour: 23 }, '2026-12-15')).toBe(false);
    expect(shouldRunExpiryJob({ date: '2026-12-16', hour: 6 }, '2026-12-15')).toBe(true);
  });
});
