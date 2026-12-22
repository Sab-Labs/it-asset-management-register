// Tiny synthetic files with the real structure of each type, built in code so no binary
// fixtures sit in the repository.

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
// The IEND chunk: zero length, the type, and its fixed CRC.
const PNG_END = [0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82];

export function samplePdf(padTo = 0): Buffer {
  const head = Buffer.from('%PDF-1.7\n1 0 obj\n<< /Type /Catalog >>\nendobj\n', 'latin1');
  const tail = Buffer.from('trailer\n<< /Root 1 0 R >>\n%%EOF\n', 'latin1');
  const padding = Buffer.alloc(Math.max(0, padTo - head.length - tail.length), 0x20);
  return Buffer.concat([head, padding, tail]);
}

/** Pixel size written into a sample's header; the image data itself is never decoded. */
export interface SampleSize {
  readonly width: number;
  readonly height: number;
}

const DEFAULT_SIZE: SampleSize = { width: 64, height: 64 };

export function samplePng(padTo = 0, size: SampleSize = DEFAULT_SIZE): Buffer {
  // An IHDR chunk: length 13, the type, width, height, then depth, colour type and three zero
  // flags. The CRC is left zero; nothing here checks it.
  const header = Buffer.alloc(25);
  header.writeUInt32BE(13, 0);
  header.write('IHDR', 4, 'latin1');
  header.writeUInt32BE(size.width, 8);
  header.writeUInt32BE(size.height, 12);
  header.writeUInt8(8, 16);
  header.writeUInt8(6, 17);
  const fixedLength = PNG_SIGNATURE.length + header.length + PNG_END.length;
  return Buffer.concat([
    Buffer.from(PNG_SIGNATURE),
    header,
    Buffer.alloc(Math.max(0, padTo - fixedLength)),
    Buffer.from(PNG_END),
  ]);
}

export function sampleJpeg(padTo = 0, size: SampleSize = DEFAULT_SIZE): Buffer {
  const start = Buffer.from([0xff, 0xd8]);
  // APP0 (JFIF): length 16, identifier, version 1.1, no density units, 1x1, no thumbnail.
  const app0 = Buffer.from([
    0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01, 0x00, 0x01,
    0x00, 0x00,
  ]);
  // SOF0: length 17, 8-bit precision, height, width, three components.
  const frame = Buffer.alloc(19);
  frame.writeUInt16BE(0xffc0, 0);
  frame.writeUInt16BE(17, 2);
  frame.writeUInt8(8, 4);
  frame.writeUInt16BE(size.height, 5);
  frame.writeUInt16BE(size.width, 7);
  frame.writeUInt8(3, 9);
  const head = Buffer.concat([start, app0, frame]);
  const tail = Buffer.from([0xff, 0xd9]);
  return Buffer.concat([head, Buffer.alloc(Math.max(0, padTo - head.length - tail.length)), tail]);
}
