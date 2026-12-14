import { conflict } from './app-error';

/**
 * Whether an error means a concurrent change beat this transaction: Prisma's P2034, or a
 * serialization failure or deadlock (SQLSTATE 40001, 40P01) that the pg driver adapter raises
 * at COMMIT without wrapping it as P2034.
 */
export function isWriteConflict(exception: unknown): boolean {
  if (!(exception instanceof Error)) return false;
  if (exception.name === 'PrismaClientKnownRequestError') {
    return 'code' in exception && exception.code === 'P2034';
  }
  if (exception.name !== 'DriverAdapterError') return false;
  const cause: unknown = exception.cause;
  return (
    typeof cause === 'object' &&
    cause !== null &&
    'kind' in cause &&
    cause.kind === 'TransactionWriteConflict'
  );
}

/**
 * Runs a serializable edit and reports a lost race the way an out-of-date edit is reported, so
 * the caller is told to reload instead of getting a generic conflict (CC-02).
 */
export async function staleOnWriteConflict<T>(work: () => Promise<T>, label: string): Promise<T> {
  try {
    return await work();
  } catch (error: unknown) {
    if (isWriteConflict(error)) {
      throw conflict(
        'STALE_UPDATE',
        `This ${label} was changed by someone else. Reload and try again`,
      );
    }
    throw error;
  }
}
