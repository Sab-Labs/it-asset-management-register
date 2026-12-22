import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { AzureBlobDocumentStore } from './azure-blob-document-store';
import { FilesystemDocumentStore } from './document-storage';
import { createDocumentStore } from './document-store';

describe('createDocumentStore', () => {
  let parent: string;

  beforeEach(async () => {
    parent = await mkdtemp(join(tmpdir(), 'itam-store-factory-'));
  });

  afterEach(async () => {
    await rm(parent, { recursive: true, force: true });
  });

  it('gives the filesystem store a prepared upload folder', async () => {
    const uploadDir = join(parent, 'uploads');

    const store = await createDocumentStore({
      documentStorage: { driver: 'filesystem' },
      uploadDir,
    });

    expect(store).toBeInstanceOf(FilesystemDocumentStore);
    expect(await readdir(uploadDir)).toEqual([]);
    await expect(store.checkReady()).resolves.toBeUndefined();
  });

  it('prepares the Azure Blob store, and leaves the upload folder alone', async () => {
    // prepare() talks to the service; the store's own tests and the Azurite suite cover it.
    const prepare = jest
      .spyOn(AzureBlobDocumentStore.prototype, 'prepare')
      .mockResolvedValue(undefined);
    const uploadDir = join(parent, 'uploads');

    const store = await createDocumentStore({
      documentStorage: {
        driver: 'azure-blob',
        endpoint: 'http://127.0.0.1:10000/itamsynthetic',
        accountName: 'itamsynthetic',
        accountKey: Buffer.alloc(64, 7).toString('base64'),
        containerPrefix: 'itam',
      },
      uploadDir,
    });

    expect(store).toBeInstanceOf(AzureBlobDocumentStore);
    expect(prepare).toHaveBeenCalledTimes(1);
    expect(await readdir(parent)).toEqual([]);
    prepare.mockRestore();
  });
});
