import { Inject, Injectable, Logger } from '@nestjs/common';
import type { OnApplicationBootstrap, OnApplicationShutdown } from '@nestjs/common';
import { APP_CONFIG } from '../config/app-config';
import type { AppConfig } from '../config/app-config';
import { shouldRunExpiryJob } from './notification-rules';
import { ExpiryNotificationsUseCase } from './use-cases/expiry-notifications.use-case';

const CHECK_EVERY_MS = 15 * 60 * 1000;

/** The local date and hour in a time zone. */
export function localClock(timeZone: string, now: Date): { date: string; hour: number } {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now);
  const part = (type: string): string => parts.find((item) => item.type === type)?.value ?? '00';
  return { date: `${part('year')}-${part('month')}-${part('day')}`, hour: Number(part('hour')) };
}

/**
 * Runs the expiry job once a day from 06:00 in the organization time zone, and at start-up when
 * that hour has passed (NOT-3). No new dependency: a timer checks every 15 minutes.
 */
@Injectable()
export class NotificationScheduler implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(NotificationScheduler.name);
  private timer: NodeJS.Timeout | undefined;
  private lastRunDate: string | null = null;
  private running = false;

  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly expiry: ExpiryNotificationsUseCase,
  ) {}

  onApplicationBootstrap(): void {
    if (!this.config.isNotificationJobEnabled) return;
    void this.tick(new Date());
    this.timer = setInterval(() => void this.tick(new Date()), CHECK_EVERY_MS);
    this.timer.unref();
  }

  onApplicationShutdown(): void {
    if (this.timer !== undefined) clearInterval(this.timer);
  }

  /** One check; a failure is logged and retried at the next tick. */
  async tick(now: Date): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      const clock = localClock(await this.expiry.timeZone(), now);
      if (!shouldRunExpiryJob(clock, this.lastRunDate)) return;
      const added = await this.expiry.run(clock.date);
      this.lastRunDate = clock.date;
      this.logger.log({ event: 'notifications.expiry_job', date: clock.date, added });
    } catch (error: unknown) {
      this.logger.error({
        event: 'notifications.expiry_job_failed',
        reason: error instanceof Error ? error.name : 'unknown',
      });
    } finally {
      this.running = false;
    }
  }
}
