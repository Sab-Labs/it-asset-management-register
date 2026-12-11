import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join, relative, resolve, sep } from 'node:path';
import { Inject, Injectable } from '@nestjs/common';
import type { OnModuleInit } from '@nestjs/common';
import { APP_CONFIG } from '../../config/app-config';
import type { AppConfig } from '../../config/app-config';

const STORAGE_NAME = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/**
 * Where a stored file lives. Only generated UUID names are accepted, and the resolved
 * path must sit directly inside the upload folder (T51).
 */
export function storagePath(root: string, storageName: string): string {
  if (!STORAGE_NAME.test(storageName)) {
    throw new Error('Refused a storage name that is not a generated UUID');
  }
  const base = resolve(root);
  const path = resolve(base, storageName);
  const inside = relative(base, path);
  if (inside !== storageName || inside.includes(sep)) {
    throw new Error('Refused a storage path outside the upload folder');
  }
  return join(base, storageName);
}

/** The bytes of uploaded documents, on local disk outside the web root. */
@Injectable()
export class DocumentStorage implements OnModuleInit {
  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {}

  /** Creates the folder at start-up, so a bad UPLOAD_DIR stops the API early. */
  async onModuleInit(): Promise<void> {
    await mkdir(this.config.uploadDir, { recursive: true, mode: 0o700 });
  }

  async write(storageName: string, bytes: Buffer): Promise<void> {
    // 'wx' refuses to overwrite an existing file.
    await writeFile(storagePath(this.config.uploadDir, storageName), bytes, {
      flag: 'wx',
      mode: 0o600,
    });
  }

  async remove(storageName: string): Promise<void> {
    await rm(storagePath(this.config.uploadDir, storageName), { force: true });
  }

  /** Files are at most 10 MB, so reading one whole is bounded. */
  read(storageName: string): Promise<Buffer> {
    return readFile(storagePath(this.config.uploadDir, storageName));
  }
}
