import { Inject, Injectable, Logger } from '@nestjs/common';
import type { OnApplicationBootstrap, OnApplicationShutdown } from '@nestjs/common';
import { APP_CONFIG } from '../../config/app-config';
import type { AppConfig } from '../../config/app-config';
import { RescanDocumentsUseCase } from './rescan-documents.use-case';

const RESCAN_EVERY_MS = 5 * 60 * 1000;

/**
 * Rescans quarantined uploads every five minutes and once at start-up (H-02, DOC-3), so a file
 * uploaded while the scanner was down is released or rejected without anyone asking. No new
 * dependency: a timer, as for the expiry notifications.
 */
@Injectable()
export class DocumentRescanScheduler implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(DocumentRescanScheduler.name);
  private timer: NodeJS.Timeout | undefined;
  private running = false;

  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly rescan: RescanDocumentsUseCase,
  ) {}

  onApplicationBootstrap(): void {
    if (!this.config.isDocumentRescanEnabled) return;
    void this.tick();
    this.timer = setInterval(() => void this.tick(), RESCAN_EVERY_MS);
    this.timer.unref();
  }

  onApplicationShutdown(): void {
    if (this.timer !== undefined) clearInterval(this.timer);
  }

  /** One run; a failure is logged and retried at the next tick. Runs never overlap. */
  async tick(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      const summary = await this.rescan.rescanQuarantined();
      if (summary.scanned > 0 || summary.pending > 0) {
        this.logger.log({ event: 'documents.rescan', ...summary });
      }
    } catch (error: unknown) {
      this.logger.error({
        event: 'documents.rescan_failed',
        reason: error instanceof Error ? error.name : 'unknown',
      });
    } finally {
      this.running = false;
    }
  }
}
