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

export function samplePng(padTo = 0): Buffer {
  const body = Buffer.from([0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52]);
  const fixedLength = PNG_SIGNATURE.length + body.length + PNG_END.length;
  return Buffer.concat([
    Buffer.from(PNG_SIGNATURE),
    body,
    Buffer.alloc(Math.max(0, padTo - fixedLength)),
    Buffer.from(PNG_END),
  ]);
}

export function sampleJpeg(padTo = 0): Buffer {
  const head = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46]);
  const tail = Buffer.from([0xff, 0xd9]);
  return Buffer.concat([head, Buffer.alloc(Math.max(0, padTo - head.length - tail.length)), tail]);
}
