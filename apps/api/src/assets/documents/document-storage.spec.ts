import { join, resolve } from 'node:path';
import { storagePath } from './document-storage';

const ROOT = resolve('synthetic-upload-root');
const NAME = '3f1c2a4e-9b7d-4c1e-8a2b-6d5e4f3a2b1c';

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

  it.each(['../outside', `${NAME}/../../x`, 'not-a-uuid', '', `/${NAME}`, `${NAME}.pdf`])(
    'refuses %j',
    (name) => {
      expect(refusal(() => storagePath(ROOT, name))).toBeInstanceOf(Error);
    },
  );
});
