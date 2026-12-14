import { constants } from 'node:fs';
import { access, stat } from 'node:fs/promises';
import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import { AppError } from '../../common/app-error';

/** The dependencies a request needs, each checked by one probe. */
export interface ReadinessProbes {
  readonly pingDatabase: () => Promise<void>;
  readonly checkUploads: () => Promise<void>;
}

export const READINESS_PROBES = Symbol('READINESS_PROBES');

/** Each check gives up after this long, so a probe never hangs the monitor (CC-07). */
const CHECK_TIMEOUT_MS = 2_000;

/** The upload folder must exist, be a folder, and be writable by this process. */
export async function checkWritableFolder(folder: string): Promise<void> {
  if (!(await stat(folder)).isDirectory()) {
    throw new Error('The upload path is not a folder');
  }
  await access(folder, constants.W_OK);
}

function withinLimit(work: Promise<void>): Promise<void> {
  let timer: NodeJS.Timeout | undefined;
  const limit = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      reject(new Error('The check timed out'));
    }, CHECK_TIMEOUT_MS);
  });
  return Promise.race([work, limit]).finally(() => {
    clearTimeout(timer);
  });
}

@Injectable()
export class CheckReadinessUseCase {
  private readonly logger = new Logger('Readiness');

  constructor(@Inject(READINESS_PROBES) private readonly probes: ReadinessProbes) {}

  /**
   * Ready means a request can be served end to end. The reply and the log name only the
   * failing check: causes may carry hosts, ports or paths (SECURITY.md section 9).
   */
  async execute(): Promise<'ok'> {
    const checks: readonly (readonly [string, () => Promise<void>])[] = [
      ['database', this.probes.pingDatabase],
      ['uploads', this.probes.checkUploads],
    ];
    for (const [check, probe] of checks) {
      try {
        await withinLimit(probe());
      } catch {
        this.logger.warn({ event: 'readiness.failed', check });
        throw new AppError(HttpStatus.SERVICE_UNAVAILABLE, 'NOT_READY', 'The service is not ready');
      }
    }
    return 'ok';
  }
}
