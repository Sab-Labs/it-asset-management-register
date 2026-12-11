import { samplePdf, sampleJpeg, samplePng } from '../../../test/support/sample-files';
import { inspectFile, MAX_IMAGE_BYTES, MAX_PDF_BYTES } from './file-checks';

function refusal(action: () => unknown): unknown {
  try {
    action();
  } catch (error) {
    return error;
  }
  throw new Error('Expected the file to be refused');
}

const UNSUPPORTED = { status: 400, code: 'UNSUPPORTED_FILE' };

describe('inspectFile', () => {
  it.each([
    ['a PDF', samplePdf(), 'document', 'application/pdf'],
    ['a PNG', samplePng(), 'image', 'image/png'],
    ['a JPEG', sampleJpeg(), 'invoice', 'image/jpeg'],
  ] as const)('recognises %s by its content', (_label, bytes, kind, contentType) => {
    expect(inspectFile(bytes, kind)).toEqual({ contentType });
  });

  it.each([
    ['plain text', Buffer.from('just some text, named invoice.pdf')],
    ['a GIF', Buffer.from('GIF89a\x01\x00\x01\x00', 'latin1')],
    ['an SVG', Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>x</script></svg>')],
    ['HTML', Buffer.from('<!doctype html><html><body>hi</body></html>')],
    ['an empty file', Buffer.alloc(0)],
  ])('refuses %s', (_label, bytes) => {
    expect(refusal(() => inspectFile(bytes, 'document'))).toMatchObject(UNSUPPORTED);
  });

  it.each([
    ['a PNG with data after its end', Buffer.concat([samplePng(), Buffer.from('PK\x03\x04')])],
    ['a JPEG with data after its end', Buffer.concat([sampleJpeg(), Buffer.from('<html>')])],
    ['a PDF without an end marker', Buffer.from('%PDF-1.7\n1 0 obj << >> endobj\n')],
    [
      'a PDF with markup near the start',
      Buffer.concat([Buffer.from('%PDF-1.7\n<script>alert(1)</script>\n'), samplePdf()]),
    ],
    [
      'a PNG with markup near the start',
      Buffer.concat([samplePng().subarray(0, 16), Buffer.from('<svg onload=x>'), samplePng()]),
    ],
  ])('refuses %s (polyglot)', (_label, bytes) => {
    expect(refusal(() => inspectFile(bytes, 'document'))).toMatchObject(UNSUPPORTED);
  });

  it('allows a PDF of exactly 10 MB and refuses one byte more', () => {
    expect(inspectFile(samplePdf(MAX_PDF_BYTES), 'document')).toEqual({
      contentType: 'application/pdf',
    });
    expect(refusal(() => inspectFile(samplePdf(MAX_PDF_BYTES + 1), 'document'))).toMatchObject(
      UNSUPPORTED,
    );
  });

  it('allows an image of exactly 5 MB and refuses one byte more', () => {
    expect(inspectFile(samplePng(MAX_IMAGE_BYTES), 'image')).toEqual({ contentType: 'image/png' });
    expect(refusal(() => inspectFile(sampleJpeg(MAX_IMAGE_BYTES + 1), 'image'))).toMatchObject(
      UNSUPPORTED,
    );
  });

  it('refuses a PDF as an image', () => {
    expect(refusal(() => inspectFile(samplePdf(), 'image'))).toMatchObject(UNSUPPORTED);
  });
});
