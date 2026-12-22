import { Logger } from '@nestjs/common';
import type { AppConfig } from '../../config/app-config';
import { DocumentRescanScheduler } from './document-rescan-scheduler';
import type { RescanDocumentsUseCase, RescanSummary } from './rescan-documents.use-case';

const NOTHING: RescanSummary = { scanned: 0, clean: 0, infected: 0, pending: 0 };

/** A stand-in for the rescan: counts runs and can fail or hang. */
class FakeRescan {
  runs = 0;
  failWith: Error | null = null;
  summary: RescanSummary = NOTHING;
  hold: Promise<void> | null = null;

  async rescanQuarantined(): Promise<RescanSummary> {
    this.runs += 1;
    if (this.hold !== null) await this.hold;
    if (this.failWith !== null) throw this.failWith;
    return this.summary;
  }
}

function scheduler(enabled: boolean, rescan: FakeRescan): DocumentRescanScheduler {
  // The fakes implement only what the scheduler calls; the casts adapt them to the class types.
  return new DocumentRescanScheduler(
    { isDocumentRescanEnabled: enabled } as unknown as AppConfig,
    rescan as unknown as RescanDocumentsUseCase,
  );
}

describe('DocumentRescanScheduler', () => {
  afterEach(() => {
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  it('rescans at start-up and every five minutes when enabled', async () => {
    jest.useFakeTimers();
    const rescan = new FakeRescan();
    const job = scheduler(true, rescan);

    job.onApplicationBootstrap();
    await jest.advanceTimersByTimeAsync(5 * 60 * 1000);
    await jest.advanceTimersByTimeAsync(5 * 60 * 1000);
    job.onApplicationShutdown();
    await jest.advanceTimersByTimeAsync(5 * 60 * 1000);

    expect(rescan.runs).toBe(3);
  });

  it('never starts when disabled', async () => {
    jest.useFakeTimers();
    const rescan = new FakeRescan();

    scheduler(false, rescan).onApplicationBootstrap();
    await jest.advanceTimersByTimeAsync(15 * 60 * 1000);

    expect(rescan.runs).toBe(0);
  });

  it('does not overlap runs', async () => {
    const rescan = new FakeRescan();
    let release = (): void => undefined;
    rescan.hold = new Promise((resolve) => {
      release = resolve;
    });
    const job = scheduler(true, rescan);

    const first = job.tick();
    await job.tick();
    release();
    await first;

    expect(rescan.runs).toBe(1);
  });

  it('logs a failure by error name only and keeps running', async () => {
    const error = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    const rescan = new FakeRescan();
    rescan.failWith = new TypeError('connection to postgresql://user:secret@db failed');
    const job = scheduler(true, rescan);

    await job.tick();
    rescan.failWith = null;
    await job.tick();

    expect(rescan.runs).toBe(2);
    expect(error).toHaveBeenCalledWith({ event: 'documents.rescan_failed', reason: 'TypeError' });
    expect(JSON.stringify(error.mock.calls)).not.toContain('secret');
  });

  it('logs a summary only when there was something to scan', async () => {
    const log = jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    const rescan = new FakeRescan();
    const job = scheduler(true, rescan);

    await job.tick();
    rescan.summary = { scanned: 2, clean: 1, infected: 1, pending: 0 };
    await job.tick();

    expect(log.mock.calls).toEqual([
      [{ event: 'documents.rescan', scanned: 2, clean: 1, infected: 1, pending: 0 }],
    ]);
  });
});
