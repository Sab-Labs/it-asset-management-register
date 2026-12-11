import { Injectable } from '@nestjs/common';

export const FILE_SCANNER = Symbol('FILE_SCANNER');

/** `unavailable` means no verdict: the file stays quarantined (DOC-3). */
export type ScanVerdict = 'clean' | 'infected' | 'unavailable';

export interface FileScanner {
  scan(bytes: Buffer): Promise<ScanVerdict>;
}

/**
 * The production scanner until Security chooses one (SEC-12). It never says clean, so
 * every upload stays quarantined and cannot be downloaded: uploads fail closed.
 */
@Injectable()
export class UnconfiguredFileScanner implements FileScanner {
  scan(): Promise<ScanVerdict> {
    return Promise.resolve('unavailable');
  }
}
