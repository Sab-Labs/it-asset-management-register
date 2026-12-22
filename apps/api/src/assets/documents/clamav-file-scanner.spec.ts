import { createServer } from 'node:net';
import type { AddressInfo, Server, Socket } from 'node:net';
import type { AppConfig } from '../../config/app-config';
import { ClamavFileScanner, parseClamdReply } from './clamav-file-scanner';

/** What the fake clamd received, and how it answers once the stream ends. */
interface FakeClamd {
  readonly port: number;
  readonly received: Buffer[];
  close(): Promise<void>;
}

type Answer = (socket: Socket, stream: Buffer) => void;

/** Speaks the INSTREAM side of the clamd protocol: a command, then length-prefixed chunks. */
async function startFakeClamd(answer: Answer): Promise<FakeClamd> {
  const received: Buffer[] = [];
  const server: Server = createServer((socket) => {
    let buffered = Buffer.alloc(0);
    socket.on('data', (chunk: Buffer) => {
      buffered = Buffer.concat([buffered, chunk]);
      const command = Buffer.from('zINSTREAM\0');
      if (!buffered.subarray(0, command.length).equals(command)) return;
      const chunks: Buffer[] = [];
      let offset = command.length;
      while (offset + 4 <= buffered.length) {
        const length = buffered.readUInt32BE(offset);
        if (length === 0) {
          const stream = Buffer.concat(chunks);
          received.push(stream);
          answer(socket, stream);
          return;
        }
        if (offset + 4 + length > buffered.length) return;
        chunks.push(buffered.subarray(offset + 4, offset + 4 + length));
        offset += 4 + length;
      }
    });
    socket.on('error', () => undefined);
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  return {
    port: (server.address() as AddressInfo).port,
    received,
    close: () =>
      new Promise<void>((resolve) => {
        server.close(() => {
          resolve();
        });
      }),
  };
}

function scannerFor(port: number, timeoutMs = 2000): ClamavFileScanner {
  const config = { clamavHost: '127.0.0.1', clamavPort: port } as unknown as AppConfig;
  return new ClamavFileScanner(config, timeoutMs);
}

const reply =
  (text: string): Answer =>
  (socket) => {
    socket.end(`${text}\0`);
  };

describe('parseClamdReply', () => {
  it.each([
    ['stream: OK', 'clean'],
    ['stream: Eicar-Test-Signature FOUND', 'infected'],
    ['stream: Win.Test.EICAR_HDB-1 FOUND', 'infected'],
    ['INSTREAM size limit exceeded. ERROR', 'unavailable'],
    ['stream: Can not allocate memory ERROR', 'unavailable'],
    ['', 'unavailable'],
    ['stream: OKAY', 'unavailable'],
    ['something unexpected', 'unavailable'],
  ])('reads %j as %s', (text, verdict) => {
    expect(parseClamdReply(text)).toBe(verdict);
  });
});

describe('ClamavFileScanner', () => {
  let clamd: FakeClamd | undefined;

  afterEach(async () => {
    await clamd?.close();
    clamd = undefined;
  });

  it('sends the whole file in chunks and reports a clean verdict', async () => {
    clamd = await startFakeClamd(reply('stream: OK'));
    // Larger than one chunk, so the length prefixes are exercised.
    const bytes = Buffer.alloc(200 * 1024, 7);

    await expect(scannerFor(clamd.port).scan(bytes)).resolves.toBe('clean');
    expect(clamd.received).toHaveLength(1);
    expect(clamd.received[0]?.equals(bytes)).toBe(true);
  });

  it('reports an infected file', async () => {
    clamd = await startFakeClamd(reply('stream: Eicar-Test-Signature FOUND'));

    await expect(scannerFor(clamd.port).scan(Buffer.from('x'))).resolves.toBe('infected');
  });

  it('scans an empty file', async () => {
    clamd = await startFakeClamd(reply('stream: OK'));

    await expect(scannerFor(clamd.port).scan(Buffer.alloc(0))).resolves.toBe('clean');
    expect(clamd.received[0]?.length).toBe(0);
  });

  it.each([
    ['clamd reports an error', reply('INSTREAM size limit exceeded. ERROR')],
    [
      'clamd closes without a verdict',
      (socket: Socket) => {
        socket.end();
      },
    ],
    [
      'the reply is cut off',
      (socket: Socket) => {
        socket.end('stream: O');
      },
    ],
  ])('fails closed when %s', async (_case, answer) => {
    clamd = await startFakeClamd(answer);

    await expect(scannerFor(clamd.port).scan(Buffer.from('x'))).resolves.toBe('unavailable');
  });

  it('fails closed when clamd never answers', async () => {
    clamd = await startFakeClamd(() => undefined);

    await expect(scannerFor(clamd.port, 200).scan(Buffer.from('x'))).resolves.toBe('unavailable');
  });

  it('fails closed when nothing listens', async () => {
    clamd = await startFakeClamd(reply('stream: OK'));
    const { port } = clamd;
    await clamd.close();
    clamd = undefined;

    await expect(scannerFor(port).scan(Buffer.from('x'))).resolves.toBe('unavailable');
  });
});
