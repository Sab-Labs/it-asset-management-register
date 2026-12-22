import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import { connect } from 'node:net';
import { APP_CONFIG } from '../../config/app-config';
import type { AppConfig } from '../../config/app-config';
import type { FileScanner, ScanVerdict } from './file-scanner';

/** Generous for a 10 MiB file on a loaded scanner; past it the file simply stays quarantined. */
const SCAN_TIMEOUT_MS = 30_000;
/** Lets tests shorten the timeout; production always uses the default. */
export const SCAN_TIMEOUT = Symbol('SCAN_TIMEOUT');
/** Below clamd's default StreamMaxLength chunking expectations, and small enough to stream. */
const CHUNK_BYTES = 64 * 1024;
/** A verdict is one short line; anything longer is not a clamd reply. */
const MAX_REPLY_BYTES = 1024;

const OK_REPLY = /^stream: OK$/;
const FOUND_REPLY = /^stream: \S.* FOUND$/;

/**
 * Reads clamd's answer to INSTREAM (SEC-12). Only the two exact success shapes count; everything
 * else, including ERROR replies, is no verdict, and the file stays quarantined (DOC-3).
 */
export function parseClamdReply(reply: string): ScanVerdict {
  if (OK_REPLY.test(reply)) return 'clean';
  if (FOUND_REPLY.test(reply)) return 'infected';
  return 'unavailable';
}

function lengthPrefix(length: number): Buffer {
  const prefix = Buffer.alloc(4);
  prefix.writeUInt32BE(length);
  return prefix;
}

/**
 * The approved malware scanner (SEC-12): ClamAV's clamd, reached over its own TCP protocol, so no
 * extra package is needed. Any failure (refused, timed out, cut off, an error reply) is reported
 * as `unavailable`, never as clean: uploads fail closed and are rescanned later.
 */
@Injectable()
export class ClamavFileScanner implements FileScanner {
  private readonly logger = new Logger(ClamavFileScanner.name);

  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Optional() @Inject(SCAN_TIMEOUT) private readonly timeoutMs: number = SCAN_TIMEOUT_MS,
  ) {}

  scan(bytes: Buffer): Promise<ScanVerdict> {
    return new Promise((resolve) => {
      let reply = Buffer.alloc(0);
      let settled = false;
      const socket = connect({ host: this.config.clamavHost, port: this.config.clamavPort });
      const finish = (verdict: ScanVerdict, reason?: string): void => {
        if (settled) return;
        settled = true;
        socket.destroy();
        if (verdict === 'unavailable') {
          // No file name, content or address: only that the scan did not give a verdict.
          this.logger.warn({ event: 'documents.scan_unavailable', reason: reason ?? 'reply' });
        }
        resolve(verdict);
      };

      socket.setTimeout(this.timeoutMs, () => {
        finish('unavailable', 'timeout');
      });
      socket.once('error', (error: NodeJS.ErrnoException) => {
        finish('unavailable', error.code ?? 'socket');
      });
      socket.on('data', (chunk: Buffer) => {
        reply = Buffer.concat([reply, chunk]);
        if (reply.length > MAX_REPLY_BYTES) finish('unavailable', 'oversized-reply');
        const end = reply.indexOf(0);
        if (end !== -1) finish(parseClamdReply(reply.subarray(0, end).toString('utf8')));
      });
      socket.once('end', () => {
        finish('unavailable', 'closed');
      });
      socket.once('connect', () => {
        socket.write('zINSTREAM\0');
        for (let offset = 0; offset < bytes.length; offset += CHUNK_BYTES) {
          const chunk = bytes.subarray(offset, offset + CHUNK_BYTES);
          socket.write(Buffer.concat([lengthPrefix(chunk.length), chunk]));
        }
        socket.write(lengthPrefix(0));
      });
    });
  }
}
