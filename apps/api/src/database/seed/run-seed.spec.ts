import { loadLocalEnvFile } from '../../config/load-local-env-file';
import { readSeedAdminInput } from './read-seed-admin-input';

const mockSeedDatabase = jest.fn();
const mockDisconnect = jest.fn();
const mockCreatePrismaClient = jest.fn();

jest.mock('../../config/load-local-env-file', () => ({ loadLocalEnvFile: jest.fn() }));
jest.mock('./read-seed-admin-input', () => ({ readSeedAdminInput: jest.fn() }));
jest.mock('./seed-database', () => ({ seedDatabase: mockSeedDatabase }));
jest.mock('../create-prisma-client', () => ({ createPrismaClient: mockCreatePrismaClient }));

// process.exit is typed never to return; this fake returns so the test can observe the call.
const fakeExit = jest.fn() as unknown as typeof process.exit;

const admin = { email: 'seed.admin@example.test', password: 'synthetic-not-a-real-password' };
const prisma = { $disconnect: mockDisconnect };

/** run-seed.ts runs when imported, so each test loads a fresh copy of it. */
async function loadRunSeed(): Promise<void> {
  jest.isolateModules(() => {
    jest.requireActual('./run-seed');
  });
  // Let the seed promise chain settle.
  await new Promise((resolve) => setImmediate(resolve));
}

describe('run-seed', () => {
  let exit: jest.SpiedFunction<typeof process.exit>;
  let consoleLog: jest.SpiedFunction<typeof console.log>;
  let consoleError: jest.SpiedFunction<typeof console.error>;
  let env: jest.ReplaceProperty<NodeJS.ProcessEnv> | undefined;

  function useDatabaseUrl(value: string | undefined): void {
    env?.restore();
    env = jest.replaceProperty(process, 'env', { ...process.env, DATABASE_URL: value });
  }

  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(readSeedAdminInput).mockReturnValue(admin);
    mockCreatePrismaClient.mockReturnValue(prisma);
    mockDisconnect.mockResolvedValue(undefined);
    exit = jest.spyOn(process, 'exit').mockImplementation(fakeExit);
    consoleLog = jest.spyOn(console, 'log').mockImplementation(() => undefined);
    consoleError = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    useDatabaseUrl('postgresql://synthetic-host/synthetic-db');
  });

  afterEach(() => {
    env?.restore();
    env = undefined;
    exit.mockRestore();
    consoleLog.mockRestore();
    consoleError.mockRestore();
  });

  it('seeds with the configured database, reports a new admin and disconnects', async () => {
    mockSeedDatabase.mockResolvedValue({ isAdminCreated: true });

    await loadRunSeed();

    expect(loadLocalEnvFile).toHaveBeenCalled();
    expect(mockCreatePrismaClient).toHaveBeenCalledWith('postgresql://synthetic-host/synthetic-db');
    expect(mockSeedDatabase).toHaveBeenCalledWith(prisma, admin);
    expect(consoleLog).toHaveBeenCalledWith(
      'Seed complete: roles and permissions synced, first Super Admin created.',
    );
    expect(mockDisconnect).toHaveBeenCalledTimes(1);
    expect(exit).not.toHaveBeenCalled();
  });

  it('reports an existing admin left unchanged', async () => {
    mockSeedDatabase.mockResolvedValue({ isAdminCreated: false });

    await loadRunSeed();

    expect(consoleLog).toHaveBeenCalledWith(
      'Seed complete: roles and permissions synced, existing Super Admin left unchanged.',
    );
  });

  it.each([undefined, ''])('refuses to run when DATABASE_URL is %p', async (value) => {
    useDatabaseUrl(value);

    await loadRunSeed();

    expect(mockCreatePrismaClient).not.toHaveBeenCalled();
    expect(consoleError).toHaveBeenCalledWith('Seed failed:', 'DATABASE_URL is required');
    expect(exit).toHaveBeenCalledWith(1);
  });

  it('disconnects and exits non-zero when seeding fails', async () => {
    mockSeedDatabase.mockRejectedValue(new Error('synthetic seed failure'));

    await loadRunSeed();

    expect(mockDisconnect).toHaveBeenCalledTimes(1);
    expect(consoleError).toHaveBeenCalledWith('Seed failed:', 'synthetic seed failure');
    expect(exit).toHaveBeenCalledWith(1);
  });

  it('does not print a non-Error failure', async () => {
    mockSeedDatabase.mockRejectedValue({ connectionString: 'synthetic-secret' });

    await loadRunSeed();

    expect(consoleError).toHaveBeenCalledWith('Seed failed:', 'unknown error');
    expect(exit).toHaveBeenCalledWith(1);
  });
});
