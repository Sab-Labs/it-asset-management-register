import { AppError } from './app-error';
import { isWriteConflict, staleOnWriteConflict } from './write-conflict';

function namedError(name: string, fields: Record<string, unknown>): Error {
  const error = new Error('internal detail');
  error.name = name;
  return Object.assign(error, fields);
}

const PRISMA_CONFLICT = namedError('PrismaClientKnownRequestError', { code: 'P2034' });
const DRIVER_CONFLICT = namedError('DriverAdapterError', {
  cause: { kind: 'TransactionWriteConflict' },
});

describe('isWriteConflict', () => {
  it('recognizes a Prisma P2034 and an unwrapped driver write conflict', () => {
    expect(isWriteConflict(PRISMA_CONFLICT)).toBe(true);
    expect(isWriteConflict(DRIVER_CONFLICT)).toBe(true);
  });

  it.each([
    ['another Prisma error', namedError('PrismaClientKnownRequestError', { code: 'P2002' })],
    ['a Prisma error without a code', namedError('PrismaClientKnownRequestError', {})],
    ['another driver error', namedError('DriverAdapterError', { cause: { kind: 'Other' } })],
    ['a driver error without a cause', namedError('DriverAdapterError', { cause: undefined })],
    [
      'a plain error with the kind',
      namedError('Error', { cause: { kind: 'TransactionWriteConflict' } }),
    ],
    ['a value that is not an error', { name: 'PrismaClientKnownRequestError', code: 'P2034' }],
  ])('ignores %s', (_label, value) => {
    expect(isWriteConflict(value)).toBe(false);
  });
});

describe('staleOnWriteConflict (CC-02)', () => {
  it('returns the result of the work', async () => {
    await expect(staleOnWriteConflict(() => Promise.resolve('done'), 'location')).resolves.toBe(
      'done',
    );
  });

  it.each([
    ['a Prisma write conflict', PRISMA_CONFLICT],
    ['a driver write conflict', DRIVER_CONFLICT],
  ])('reports %s as STALE_UPDATE', async (_label, error) => {
    const outcome = staleOnWriteConflict(() => Promise.reject(error), 'location');

    await expect(outcome).rejects.toBeInstanceOf(AppError);
    await expect(outcome).rejects.toMatchObject({ status: 409, code: 'STALE_UPDATE' });
  });

  it('passes every other error through unchanged', async () => {
    const other = new Error('unrelated');

    await expect(staleOnWriteConflict(() => Promise.reject(other), 'location')).rejects.toBe(other);
  });
});
