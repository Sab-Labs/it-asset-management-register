import { DATABASE_POOL_LIMITS, databasePoolConfig } from './database-pool';

describe('databasePoolConfig', () => {
  it('bounds every wait so a slow or unreachable database cannot hold a request open', () => {
    const config = databasePoolConfig('postgresql://synthetic@127.0.0.1:5432/example');

    expect(config).toEqual({
      connectionString: 'postgresql://synthetic@127.0.0.1:5432/example',
      connectionTimeoutMillis: 5_000,
      statement_timeout: 15_000,
      query_timeout: 20_000,
      idle_in_transaction_session_timeout: 30_000,
    });
  });

  it('lets the driver give up on a query only after the server-side limit', () => {
    expect(DATABASE_POOL_LIMITS.queryTimeoutMs).toBeGreaterThan(
      DATABASE_POOL_LIMITS.statementTimeoutMs,
    );
    expect(DATABASE_POOL_LIMITS.idleInTransactionTimeoutMs).toBeGreaterThan(
      DATABASE_POOL_LIMITS.queryTimeoutMs,
    );
  });
});
