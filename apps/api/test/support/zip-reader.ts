import { crc32, inflateRawSync } from 'node:zlib';

export interface ZipEntry {
  readonly name: string;
  readonly text: string;
}

/**
 * A minimal reader for the files the writer produces: walks the central directory, checks
 * every local header, size and CRC-32, and inflates each entry. Throws on any mismatch.
 */
export function readZip(zip: Buffer): ZipEntry[] {
  const end = zip.length - 22;
  check(zip.readUInt32LE(end) === 0x06054b50, 'end-of-directory signature');
  const count = zip.readUInt16LE(end + 10);
  let offset = zip.readUInt32LE(end + 16);
  const entries: ZipEntry[] = [];
  for (let index = 0; index < count; index += 1) {
    check(zip.readUInt32LE(offset) === 0x02014b50, 'central-directory signature');
    const method = zip.readUInt16LE(offset + 10);
    const crc = zip.readUInt32LE(offset + 16);
    const compressedSize = zip.readUInt32LE(offset + 20);
    const size = zip.readUInt32LE(offset + 24);
    const nameLength = zip.readUInt16LE(offset + 28);
    const localOffset = zip.readUInt32LE(offset + 42);
    const name = zip.subarray(offset + 46, offset + 46 + nameLength).toString('utf8');
    check(zip.readUInt32LE(localOffset) === 0x04034b50, 'local-header signature');
    const localNameLength = zip.readUInt16LE(localOffset + 26);
    const dataStart = localOffset + 30 + localNameLength;
    const compressed = zip.subarray(dataStart, dataStart + compressedSize);
    check(method === 8, 'deflate method');
    const data = inflateRawSync(compressed);
    check(data.length === size, 'uncompressed size');
    check(crc32(data) === crc, 'CRC-32');
    entries.push({ name, text: data.toString('utf8') });
    offset += 46 + nameLength;
  }
  return entries;
}

function check(condition: boolean, what: string): void {
  if (!condition) {
    throw new Error(`zip check failed: ${what}`);
  }
}
