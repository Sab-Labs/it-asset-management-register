import type { ContainerClient } from '@azure/storage-blob';
import type { AssetDocumentKind } from '../../generated/prisma/enums';
import { AzureBlobDocumentStore, documentContainerNames } from './azure-blob-document-store';
import type { StoredFileRef } from './document-store';

const NAME = '3f1c2a4e-9b7d-4c1e-8a2b-6d5e4f3a2b1c';
const KINDS: readonly AssetDocumentKind[] = ['IMAGE', 'INVOICE', 'DOCUMENT', 'SERVICE_REPORT'];
const UNSAFE_NAMES = ['../outside', `${NAME}/../../x`, 'not-a-uuid', '', `/${NAME}`, `${NAME}.pdf`];
// Azure's container naming rule: 3–63 lower-case letters, digits and single hyphens.
const CONTAINER_NAME = /^(?=.{3,63}$)[a-z0-9](?:[a-z0-9]|-(?=[a-z0-9]))*$/;

/** Stands in for one Azure container: only the calls the store makes. Test-only. */
class FakeContainer {
  readonly blobs = new Map<string, Buffer>();
  exists = false;
  publicAccess: string | undefined = undefined;
  readonly createIfNotExists = jest.fn(() => {
    this.exists = true;
    return Promise.resolve({ succeeded: true });
  });
  readonly getAccessPolicy = jest.fn(() =>
    Promise.resolve({ blobPublicAccess: this.publicAccess, signedIdentifiers: [] }),
  );
  readonly getProperties = jest.fn(() =>
    this.exists ? Promise.resolve({}) : Promise.reject(new Error('ContainerNotFound')),
  );
  readonly uploadData = jest.fn(
    (name: string, bytes: Buffer, options: { conditions?: { ifNoneMatch?: string } }) => {
      if (options.conditions?.ifNoneMatch === '*' && this.blobs.has(name)) {
        return Promise.reject(new Error('BlobAlreadyExists'));
      }
      this.blobs.set(name, Buffer.from(bytes));
      return Promise.resolve({});
    },
  );
  readonly downloadToBuffer = jest.fn((name: string, offset: number, count: number) => {
    const bytes = this.blobs.get(name);
    return bytes === undefined
      ? Promise.reject(new Error('BlobNotFound'))
      : Promise.resolve(bytes.subarray(offset, offset + count));
  });
  readonly getBlockBlobClient = jest.fn((name: string) => ({
    uploadData: (bytes: Buffer, options: { conditions?: { ifNoneMatch?: string } }) =>
      this.uploadData(name, bytes, options),
  }));
  readonly getBlobClient = jest.fn((name: string) => ({
    getProperties: () => {
      const bytes = this.blobs.get(name);
      return bytes === undefined
        ? Promise.reject(new Error('BlobNotFound'))
        : Promise.resolve({ contentLength: bytes.length });
    },
    downloadToBuffer: (offset: number, count: number) => this.downloadToBuffer(name, offset, count),
    deleteIfExists: () => {
      this.blobs.delete(name);
      return Promise.resolve({ succeeded: true });
    },
  }));
}

function setup(maxBytes = 1024) {
  const fakes = {
    IMAGE: new FakeContainer(),
    INVOICE: new FakeContainer(),
    DOCUMENT: new FakeContainer(),
    SERVICE_REPORT: new FakeContainer(),
  };
  // The fakes implement only the ContainerClient calls the store makes.
  const store = new AzureBlobDocumentStore(
    fakes as unknown as Readonly<Record<AssetDocumentKind, ContainerClient>>,
    maxBytes,
  );
  return { store, fakes };
}

describe('documentContainerNames', () => {
  it('derives one container per document kind from the prefix', () => {
    expect(documentContainerNames('itam')).toEqual({
      IMAGE: 'itam-asset-images',
      INVOICE: 'itam-invoices',
      DOCUMENT: 'itam-documents',
      SERVICE_REPORT: 'itam-maintenance-reports',
    });
  });

  it.each(['itam', 'a', 'itam-prod2', 'a'.repeat(43)])(
    'gives valid Azure container names for the prefix %j',
    (prefix) => {
      for (const name of Object.values(documentContainerNames(prefix))) {
        expect(name).toMatch(CONTAINER_NAME);
      }
    },
  );
});

describe('AzureBlobDocumentStore', () => {
  describe('prepare', () => {
    it('creates every container without public access', async () => {
      const { store, fakes } = setup();

      await store.prepare();

      for (const kind of KINDS) {
        // No access option: Azure creates the container private.
        expect(fakes[kind].createIfNotExists).toHaveBeenCalledWith();
        expect(fakes[kind].exists).toBe(true);
      }
    });

    it.each(['blob', 'container'])(
      'refuses to start when a container allows %s-level public access',
      async (level) => {
        const { store, fakes } = setup();
        fakes.DOCUMENT.publicAccess = level;

        await expect(store.prepare()).rejects.toThrow('public access');
      },
    );
  });

  it('writes each kind to its own container under the UUID, refusing to overwrite', async () => {
    const { store, fakes } = setup();
    await store.prepare();

    for (const kind of KINDS) {
      await store.write({ kind, storageName: NAME }, Buffer.from(kind));
    }

    for (const kind of KINDS) {
      expect(fakes[kind].blobs.get(NAME)?.toString()).toBe(kind);
      expect(fakes[kind].uploadData).toHaveBeenCalledWith(NAME, expect.any(Buffer), {
        conditions: { ifNoneMatch: '*' },
      });
    }
    await expect(
      store.write({ kind: 'INVOICE', storageName: NAME }, Buffer.from('second')),
    ).rejects.toThrow('BlobAlreadyExists');
    expect(fakes.INVOICE.blobs.get(NAME)?.toString()).toBe('INVOICE');
  });

  it('reads back exactly the bytes it wrote, from the right container', async () => {
    const { store } = setup();
    const invoice: StoredFileRef = { kind: 'INVOICE', storageName: NAME };
    await store.write(invoice, Buffer.from('%PDF-1.7 synthetic'));

    expect((await store.read(invoice)).toString()).toBe('%PDF-1.7 synthetic');
    await expect(store.read({ kind: 'IMAGE', storageName: NAME })).rejects.toThrow('BlobNotFound');
  });

  it('returns an empty buffer for an empty blob without downloading', async () => {
    const { store, fakes } = setup();
    fakes.DOCUMENT.blobs.set(NAME, Buffer.alloc(0));

    expect(await store.read({ kind: 'DOCUMENT', storageName: NAME })).toEqual(Buffer.alloc(0));
    expect(fakes.DOCUMENT.downloadToBuffer).not.toHaveBeenCalled();
  });

  it('refuses a blob larger than the upload limit before downloading it', async () => {
    const { store, fakes } = setup(8);
    fakes.DOCUMENT.blobs.set(NAME, Buffer.alloc(9));

    await expect(store.read({ kind: 'DOCUMENT', storageName: NAME })).rejects.toThrow(
      'larger than the upload limit',
    );
    expect(fakes.DOCUMENT.downloadToBuffer).not.toHaveBeenCalled();
  });

  it('removes a blob, and removing it again is not an error', async () => {
    const { store, fakes } = setup();
    const image: StoredFileRef = { kind: 'IMAGE', storageName: NAME };
    await store.write(image, Buffer.from('png'));

    await store.remove(image);
    await store.remove(image);

    expect(fakes.IMAGE.blobs.size).toBe(0);
  });

  describe.each(UNSAFE_NAMES)('with the unsafe storage name %j', (storageName) => {
    it('refuses to write, read or remove before any request is made', async () => {
      const { store, fakes } = setup();
      const ref: StoredFileRef = { kind: 'DOCUMENT', storageName };

      await expect(store.write(ref, Buffer.from('x'))).rejects.toThrow('generated UUID');
      await expect(store.read(ref)).rejects.toThrow('generated UUID');
      await expect(store.remove(ref)).rejects.toThrow('generated UUID');
      expect(fakes.DOCUMENT.getBlockBlobClient).not.toHaveBeenCalled();
      expect(fakes.DOCUMENT.getBlobClient).not.toHaveBeenCalled();
    });
  });

  describe('checkReady', () => {
    it('passes when every container answers', async () => {
      const { store } = setup();
      await store.prepare();

      await expect(store.checkReady()).resolves.toBeUndefined();
    });

    it('fails when a container is missing', async () => {
      const { store, fakes } = setup();
      await store.prepare();
      fakes.SERVICE_REPORT.exists = false;

      await expect(store.checkReady()).rejects.toThrow('ContainerNotFound');
    });
  });
});
