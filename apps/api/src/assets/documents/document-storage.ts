import { constants } from 'node:fs';
import { access, mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { join, relative, resolve, sep } from 'node:path';
import type { DocumentStore, StoredFileRef } from './document-store';

const STORAGE_NAME_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** Every store accepts only the UUID names the API generates (T51, T158). */
export function assertStorageName(storageName: string): void {
  if (!STORAGE_NAME_PATTERN.test(storageName)) {
    throw new Error('Refused a storage name that is not a generated UUID');
  }
}

/**
 * Where a stored file lives. Only generated UUID names are accepted, and the resolved
 * path must sit directly inside the upload folder (T51).
 */
export function storagePath(root: string, storageName: string): string {
  assertStorageName(storageName);
  const base = resolve(root);
  const path = resolve(base, storageName);
  const inside = relative(base, path);
  if (inside !== storageName || inside.includes(sep)) {
    throw new Error('Refused a storage path outside the upload folder');
  }
  return join(base, storageName);
}

/**
 * The bytes of uploaded documents, on local disk outside the web root (DOC-2). Every kind
 * shares one flat folder of UUID-named files: the layout files were stored in before the
 * DocumentStore interface existed, so they stay readable without any migration.
 */
export class FilesystemDocumentStore implements DocumentStore {
  constructor(private readonly root: string) {}

  /** Creates the folder at start-up, so a bad UPLOAD_DIR stops the API early. */
  async prepare(): Promise<void> {
    await mkdir(this.root, { recursive: true, mode: 0o700 });
  }

  async write(file: StoredFileRef, bytes: Buffer): Promise<void> {
    // 'wx' refuses to overwrite an existing file.
    await writeFile(this.pathOf(file), bytes, { flag: 'wx', mode: 0o600 });
  }

  async read(file: StoredFileRef): Promise<Buffer> {
    return readFile(this.pathOf(file));
  }

  async remove(file: StoredFileRef): Promise<void> {
    await rm(this.pathOf(file), { force: true });
  }

  /** The folder must exist, be a folder, and be writable by this process. */
  async checkReady(): Promise<void> {
    if (!(await stat(this.root)).isDirectory()) {
      throw new Error('The upload path is not a folder');
    }
    await access(this.root, constants.W_OK);
  }

  /** Every method is async, so an unsafe name reaches callers as a rejected promise. */
  private pathOf(file: StoredFileRef): string {
    return storagePath(this.root, file.storageName);
  }
}
