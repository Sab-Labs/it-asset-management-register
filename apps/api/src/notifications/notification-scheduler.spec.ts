import { Logger } from '@nestjs/common';
import type { AppConfig } from '../config/app-config';
import { NotificationScheduler, localClock } from './notification-scheduler';
import type { ExpiryNotificationsUseCase } from './use-cases/expiry-notifications.use-case';

/** A stand-in for the expiry job: records the days it ran for. */
class FakeExpiry {
  runs: string[] = [];
  zone = 'UTC';
  failWith: Error | null = null;

  timeZone(): Promise<string> {
    return Promise.resolve(this.zone);
  }

  run(day: string): Promise<number> {
    if (this.failWith !== null) {
      return Promise.reject(this.failWith);
    }
    this.runs.push(day);
    return Promise.resolve(2);
  }
}

function scheduler(enabled: boolean, expiry: FakeExpiry): NotificationScheduler {
  // The fakes implement only what the scheduler calls; the casts adapt them to the class types.
  return new NotificationScheduler(
    { isNotificationJobEnabled: enabled } as unknown as AppConfig,
    expiry as unknown as ExpiryNotificationsUseCase,
  );
}

describe('localClock', () => {
  it('gives the date and hour in the organization time zone', () => {
    const now = new Date('2027-01-10T01:30:00Z');

    expect(localClock('UTC', now)).toEqual({ date: '2027-01-10', hour: 1 });
    expect(localClock('Asia/Kolkata', now)).toEqual({ date: '2027-01-10', hour: 7 });
    expect(localClock('America/New_York', now)).toEqual({ date: '2027-01-09', hour: 20 });
  });
});

describe('NotificationScheduler', () => {
  beforeEach(() => {
    jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
  });

  afterEach(() => {
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  it('does not run before 06:00, runs once after it, and again the next day (NOT-U04)', async () => {
    const expiry = new FakeExpiry();
    const job = scheduler(true, expiry);

    await job.tick(new Date('2027-01-10T05:59:00Z'));
    await job.tick(new Date('2027-01-10T06:00:00Z'));
    await job.tick(new Date('2027-01-10T18:00:00Z'));
    await job.tick(new Date('2027-01-11T07:00:00Z'));

    expect(expiry.runs).toEqual(['2027-01-10', '2027-01-11']);
  });

  it('uses the organization time zone for the day and hour', async () => {
    const expiry = new FakeExpiry();
    expiry.zone = 'Asia/Kolkata';

    await scheduler(true, expiry).tick(new Date('2027-01-10T01:00:00Z'));

    expect(expiry.runs).toEqual(['2027-01-10']);
  });

  it('logs a failure without names or text and tries again at the next tick', async () => {
    const errors = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    const expiry = new FakeExpiry();
    const job = scheduler(true, expiry);

    expiry.failWith = new TypeError('Synthetic failure');
    await job.tick(new Date('2027-01-10T07:00:00Z'));
    expiry.failWith = null;
    await job.tick(new Date('2027-01-10T07:30:00Z'));

    expect(errors.mock.calls.map((call: unknown[]) => call[0])).toEqual([
      { event: 'notifications.expiry_job_failed', reason: 'TypeError' },
    ]);
    expect(expiry.runs).toEqual(['2027-01-10']);
  });

  it('skips a tick while the previous one is still running', async () => {
    const expiry = new FakeExpiry();
    const job = scheduler(true, expiry);

    await Promise.all([
      job.tick(new Date('2027-01-10T07:00:00Z')),
      job.tick(new Date('2027-01-11T07:00:00Z')),
    ]);

    expect(expiry.runs).toEqual(['2027-01-10']);
  });

  it('starts nothing when the job is switched off', () => {
    jest.useFakeTimers();
    const expiry = new FakeExpiry();
    const job = scheduler(false, expiry);

    job.onApplicationBootstrap();
    jest.advanceTimersByTime(24 * 60 * 60 * 1000);
    job.onApplicationShutdown();

    expect(jest.getTimerCount()).toBe(0);
    expect(expiry.runs).toEqual([]);
  });

  it('checks at start-up and every 15 minutes, and stops on shutdown', async () => {
    jest.useFakeTimers({ now: new Date('2027-01-10T05:50:00Z') });
    const expiry = new FakeExpiry();
    const job = scheduler(true, expiry);

    job.onApplicationBootstrap();
    await jest.advanceTimersByTimeAsync(0);
    expect(expiry.runs).toEqual([]);
    await jest.advanceTimersByTimeAsync(15 * 60 * 1000);
    expect(expiry.runs).toEqual(['2027-01-10']);

    job.onApplicationShutdown();
    expect(jest.getTimerCount()).toBe(0);
  });
});
