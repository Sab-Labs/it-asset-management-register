import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { FilesystemDocumentStore, storagePath } from './document-storage';
import type { StoredFileRef } from './document-store';

const ROOT = resolve('synthetic-upload-root');
const NAME = '3f1c2a4e-9b7d-4c1e-8a2b-6d5e4f3a2b1c';
const OTHER = '8d2e6b1a-4c3f-4e5a-9b7c-1a2b3c4d5e6f';
const INVOICE: StoredFileRef = { kind: 'INVOICE', storageName: NAME };
const UNSAFE_NAMES = ['../outside', `${NAME}/../../x`, 'not-a-uuid', '', `/${NAME}`, `${NAME}.pdf`];

function refusal(action: () => unknown): unknown {
  try {
    action();
  } catch (error) {
    return error;
  }
  throw new Error('Expected the path to be refused');
}

describe('storagePath', () => {
  it('puts a UUID name directly inside the upload folder', () => {
    expect(storagePath(ROOT, NAME)).toBe(join(ROOT, NAME));
  });

  it.each(UNSAFE_NAMES)('refuses %j', (name) => {
    expect(refusal(() => storagePath(ROOT, name))).toBeInstanceOf(Error);
  });
});

describe('FilesystemDocumentStore', () => {
  let parent: string;
  let root: string;
  let store: FilesystemDocumentStore;

  beforeEach(async () => {
    parent = await mkdtemp(join(tmpdir(), 'itam-store-'));
    root = join(parent, 'uploads');
    store = new FilesystemDocumentStore(root);
    await store.prepare();
  });

  afterEach(async () => {
    await rm(parent, { recursive: true, force: true });
  });

  it('creates the upload folder when prepared', async () => {
    expect(await readdir(root)).toEqual([]);
  });

  it('reads back exactly the bytes it wrote', async () => {
    const bytes = Buffer.from('%PDF-1.7 synthetic');
    await store.write(INVOICE, bytes);

    expect(await store.read(INVOICE)).toEqual(bytes);
  });

  // Regression: files stored before the storage interface existed must stay readable, so the
  // layout stays one flat folder of UUID-named files whatever the kind.
  it('keeps the existing flat layout, so files stored earlier stay readable', async () => {
    await writeFile(join(root, NAME), 'stored before the interface');

    expect((await store.read({ kind: 'SERVICE_REPORT', storageName: NAME })).toString()).toBe(
      'stored before the interface',
    );
    await store.write({ kind: 'IMAGE', storageName: OTHER }, Buffer.from('png'));
    expect((await readFile(join(root, OTHER))).toString()).toBe('png');
    expect((await readdir(root)).sort()).toEqual([NAME, OTHER].sort());
  });

  it('never overwrites a stored file', async () => {
    await store.write(INVOICE, Buffer.from('first'));

    await expect(store.write(INVOICE, Buffer.from('second'))).rejects.toThrow();
    expect((await store.read(INVOICE)).toString()).toBe('first');
  });

  it('fails to read a file that does not exist', async () => {
    await expect(store.read(INVOICE)).rejects.toThrow();
  });

  it('removes a file, and removing it again is not an error', async () => {
    await store.write(INVOICE, Buffer.from('bytes'));
    await store.remove(INVOICE);
    await store.remove(INVOICE);

    expect(await readdir(root)).toEqual([]);
  });

  describe.each(UNSAFE_NAMES)('with the unsafe storage name %j', (storageName) => {
    const ref: StoredFileRef = { kind: 'DOCUMENT', storageName };

    it('refuses to write, read or remove, and touches nothing outside the folder', async () => {
      await expect(store.write(ref, Buffer.from('x'))).rejects.toThrow();
      await expect(store.read(ref)).rejects.toThrow();
      await expect(store.remove(ref)).rejects.toThrow();
      expect(await readdir(parent)).toEqual(['uploads']);
    });
  });

  describe('checkReady', () => {
    it('passes when the folder exists and can be written', async () => {
      await expect(store.checkReady()).resolves.toBeUndefined();
    });

    it('fails when the folder has gone', async () => {
      await rm(root, { recursive: true, force: true });

      await expect(store.checkReady()).rejects.toThrow();
    });

    it('fails when the path is a file, not a folder', async () => {
      await rm(root, { recursive: true, force: true });
      await writeFile(root, 'not a folder');

      await expect(store.checkReady()).rejects.toThrow();
    });
  });
});
