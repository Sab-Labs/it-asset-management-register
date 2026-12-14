import type { PoolConfig } from 'pg';

/**
 * Upper bounds for every database wait (CC-03), so a slow or unreachable database answers a
 * request with a 503 instead of holding it open. The driver's query timeout sits above the
 * server's statement timeout, so PostgreSQL normally cancels first and reports SQLSTATE 57014.
 */
export const DATABASE_POOL_LIMITS = {
  connectTimeoutMs: 5_000,
  statementTimeoutMs: 15_000,
  queryTimeoutMs: 20_000,
  idleInTransactionTimeoutMs: 30_000,
} as const;

export function databasePoolConfig(connectionString: string): PoolConfig {
  return {
    connectionString,
    connectionTimeoutMillis: DATABASE_POOL_LIMITS.connectTimeoutMs,
    statement_timeout: DATABASE_POOL_LIMITS.statementTimeoutMs,
    query_timeout: DATABASE_POOL_LIMITS.queryTimeoutMs,
    idle_in_transaction_session_timeout: DATABASE_POOL_LIMITS.idleInTransactionTimeoutMs,
  };
}
