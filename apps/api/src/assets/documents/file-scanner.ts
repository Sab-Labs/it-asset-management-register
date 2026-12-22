export const FILE_SCANNER = Symbol('FILE_SCANNER');

/** `unavailable` means no verdict: the file stays quarantined (DOC-3). */
export type ScanVerdict = 'clean' | 'infected' | 'unavailable';

/** Implemented by ClamavFileScanner (SEC-12); tests substitute their own. */
export interface FileScanner {
  scan(bytes: Buffer): Promise<ScanVerdict>;
}
