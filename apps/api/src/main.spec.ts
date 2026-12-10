import { configureApp } from './app-setup';

const mockCreate = jest.fn();

jest.mock('@nestjs/core', () => ({ NestFactory: { create: mockCreate } }));
jest.mock('./app-setup', () => ({ configureApp: jest.fn() }));
jest.mock('./app.module', () => ({ AppModule: 'AppModule' }));

// process.exit is typed never to return; this fake returns so the test can observe the call.
const fakeExit = jest.fn() as unknown as typeof process.exit;

const config = { port: 4321 };

/** main.ts starts the server when imported, so each test loads a fresh copy of it. */
async function loadMain(): Promise<void> {
  jest.isolateModules(() => {
    jest.requireActual('./main');
  });
  // Let the bootstrap promise chain settle.
  await new Promise((resolve) => setImmediate(resolve));
}

describe('main', () => {
  let exit: jest.SpiedFunction<typeof process.exit>;
  let consoleError: jest.SpiedFunction<typeof console.error>;

  beforeEach(() => {
    jest.clearAllMocks();
    exit = jest.spyOn(process, 'exit').mockImplementation(fakeExit);
    consoleError = jest.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => {
    exit.mockRestore();
    consoleError.mockRestore();
  });

  it('configures the app and listens on the configured port', async () => {
    const listen = jest.fn().mockResolvedValue(undefined);
    // The fresh module copy has its own APP_CONFIG token, so the fake answers any token.
    const app = { get: jest.fn().mockReturnValue(config), listen };
    mockCreate.mockResolvedValue(app);

    await loadMain();

    expect(configureApp).toHaveBeenCalledWith(app, config);
    expect(listen).toHaveBeenCalledWith(4321);
    expect(exit).not.toHaveBeenCalled();
  });

  it('exits non-zero with the message only when startup fails', async () => {
    mockCreate.mockRejectedValue(new Error('synthetic startup failure'));

    await loadMain();

    expect(consoleError).toHaveBeenCalledWith('API failed to start:', 'synthetic startup failure');
    expect(exit).toHaveBeenCalledWith(1);
  });

  it('does not print a non-Error rejection', async () => {
    mockCreate.mockRejectedValue({ connectionString: 'synthetic-secret' });

    await loadMain();

    expect(consoleError).toHaveBeenCalledWith('API failed to start:', 'unknown error');
    expect(exit).toHaveBeenCalledWith(1);
  });
});
