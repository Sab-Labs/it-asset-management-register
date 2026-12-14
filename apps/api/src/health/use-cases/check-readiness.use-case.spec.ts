import { Logger } from '@nestjs/common';
import { AppError } from '../../common/app-error';
import { CheckReadinessUseCase } from './check-readiness.use-case';
import type { ReadinessProbes } from './check-readiness.use-case';

function probes(overrides: Partial<ReadinessProbes> = {}): ReadinessProbes {
  return {
    pingDatabase: () => Promise.resolve(),
    checkUploads: () => Promise.resolve(),
    ...overrides,
  };
}

async function refusal(work: Promise<unknown>): Promise<AppError> {
  try {
    await work;
  } catch (error: unknown) {
    if (error instanceof AppError) return error;
    throw error;
  }
  throw new Error('Expected the readiness check to fail');
}

describe('CheckReadinessUseCase', () => {
  let warnLog: jest.SpyInstance;

  beforeEach(() => {
    warnLog = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
  });

  afterEach(() => {
    jest.useRealTimers();
    warnLog.mockRestore();
  });

  it('is ready when the database answers and uploads can be written', async () => {
    await expect(new CheckReadinessUseCase(probes()).execute()).resolves.toBe('ok');
    expect(warnLog).not.toHaveBeenCalled();
  });

  it.each([
    [
      'database',
      { pingDatabase: () => Promise.reject(new Error('connect ECONNREFUSED 10.0.0.5')) },
    ],
    ['uploads', { checkUploads: () => Promise.reject(new Error('EACCES /srv/secret/uploads')) }],
  ])('is not ready when the %s check fails, and says only which check', async (check, broken) => {
    const error = await refusal(new CheckReadinessUseCase(probes(broken)).execute());

    expect(error.getStatus()).toBe(503);
    expect(error.code).toBe('NOT_READY');
    expect(error.message).toBe('The service is not ready');
    expect(warnLog).toHaveBeenCalledWith({ event: 'readiness.failed', check });
    // The cause stays out of the log line and the reply: it may hold hosts or paths.
    expect(JSON.stringify(warnLog.mock.calls)).not.toMatch(/10\.0\.0\.5|secret/);
  });

  it('gives up on a check that hangs, after its time limit', async () => {
    jest.useFakeTimers();
    const hanging = new CheckReadinessUseCase(
      probes({ pingDatabase: () => new Promise<void>(() => undefined) }),
    ).execute();
    const outcome = refusal(hanging);

    await jest.advanceTimersByTimeAsync(2_000);

    expect((await outcome).code).toBe('NOT_READY');
    expect(warnLog).toHaveBeenCalledWith({ event: 'readiness.failed', check: 'database' });
  });

  it('reports the first failing check only once', async () => {
    const error = await refusal(
      new CheckReadinessUseCase(
        probes({
          pingDatabase: () => Promise.reject(new Error('down')),
          checkUploads: () => Promise.reject(new Error('down')),
        }),
      ).execute(),
    );

    expect(error.code).toBe('NOT_READY');
    expect(warnLog).toHaveBeenCalledTimes(1);
    expect(warnLog).toHaveBeenCalledWith({ event: 'readiness.failed', check: 'database' });
  });
});
