import { samplePdf, sampleJpeg, samplePng } from '../../test/support/sample-files';
import { inspectLogo, logoUrl, MAX_LOGO_BYTES, MAX_LOGO_SIDE, MIN_LOGO_SIDE } from './logo-rules';

const UNSUPPORTED = { code: 'UNSUPPORTED_FILE', status: 400 };

function refusalOf(bytes: Buffer): unknown {
  try {
    inspectLogo(bytes);
  } catch (error: unknown) {
    return error;
  }
  return undefined;
}

/** A well-formed PNG whose first chunk is not the IHDR header. */
function pngWithoutHeader(): Buffer {
  const png = samplePng();
  png.write('tEXt', 12, 'latin1');
  return png;
}

/** Start of scan (FFDA) before any frame header: the size is unknown. */
function jpegWithoutFrame(): Buffer {
  return Buffer.from([
    0xff, 0xd8, 0xff, 0xda, 0x00, 0x08, 0x01, 0x01, 0x00, 0x00, 0x3f, 0x00, 0xff, 0xd9,
  ]);
}

describe('inspectLogo', () => {
  it('accepts a PNG and a JPEG, judged by their bytes', () => {
    expect(inspectLogo(samplePng())).toEqual({ contentType: 'image/png' });
    expect(inspectLogo(sampleJpeg())).toEqual({ contentType: 'image/jpeg' });
  });

  it('accepts a logo of exactly the size limit', () => {
    expect(inspectLogo(samplePng(MAX_LOGO_BYTES))).toEqual({ contentType: 'image/png' });
  });

  it.each([
    ['the smallest PNG', samplePng(0, { width: MIN_LOGO_SIDE, height: MIN_LOGO_SIDE })],
    ['the largest PNG', samplePng(0, { width: MAX_LOGO_SIDE, height: MAX_LOGO_SIDE })],
    ['a wide PNG', samplePng(0, { width: MAX_LOGO_SIDE, height: MIN_LOGO_SIDE })],
    ['the smallest JPEG', sampleJpeg(0, { width: MIN_LOGO_SIDE, height: MIN_LOGO_SIDE })],
    ['the largest JPEG', sampleJpeg(0, { width: MAX_LOGO_SIDE, height: MAX_LOGO_SIDE })],
  ])('accepts %s within the pixel limits', (_label, bytes) => {
    expect(() => inspectLogo(bytes)).not.toThrow();
  });

  it('finds the JPEG frame size after other segments and fill bytes', () => {
    const plain = sampleJpeg(0, { width: MAX_LOGO_SIDE + 1, height: 64 });
    // A comment segment and two fill bytes before the frame header.
    const withComment = Buffer.concat([
      plain.subarray(0, 20),
      Buffer.from([0xff, 0xfe, 0x00, 0x05, 0x61, 0x62, 0x63, 0xff, 0xff]),
      plain.subarray(20),
    ]);
    expect(refusalOf(withComment)).toMatchObject(UNSUPPORTED);
  });

  it.each([
    ['a PNG narrower than the minimum', samplePng(0, { width: MIN_LOGO_SIDE - 1, height: 64 })],
    ['a PNG taller than the maximum', samplePng(0, { width: 64, height: MAX_LOGO_SIDE + 1 })],
    // A tiny file that would decode to a huge bitmap in every browser that shows it.
    ['a decompression bomb', samplePng(0, { width: 0x7fffffff, height: 0x7fffffff })],
    ['a JPEG wider than the maximum', sampleJpeg(0, { width: MAX_LOGO_SIDE + 1, height: 64 })],
    ['a JPEG with no height', sampleJpeg(0, { width: 64, height: 0 })],
    ['a PNG without an IHDR header', pngWithoutHeader()],
    ['a JPEG whose scan starts before any frame header', jpegWithoutFrame()],
    ['a JPEG cut off inside a segment', sampleJpeg().subarray(0, 12)],
  ])('refuses %s with UNSUPPORTED_FILE', (_label, bytes) => {
    expect(refusalOf(bytes)).toMatchObject(UNSUPPORTED);
  });

  it.each([
    ['an empty file', Buffer.alloc(0)],
    ['a file one byte over the limit', samplePng(MAX_LOGO_BYTES + 1)],
    ['a PDF', samplePdf()],
    ['an SVG', Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script/></svg>')],
    ['plain text', Buffer.from('not an image')],
    ['a PNG with data after its end', Buffer.concat([samplePng(), Buffer.from('<html>')])],
    [
      'a PNG that carries markup',
      Buffer.concat([samplePng().subarray(0, 16), Buffer.from('<script>'), samplePng()]),
    ],
  ])('refuses %s with UNSUPPORTED_FILE', (_label, bytes) => {
    let refusal: unknown;
    try {
      inspectLogo(bytes);
    } catch (error: unknown) {
      refusal = error;
    }
    expect(refusal).toMatchObject({ code: 'UNSUPPORTED_FILE', status: 400 });
  });
});

describe('logoUrl', () => {
  it('points at the public logo with a version taken from the content hash', () => {
    expect(logoUrl('ab'.repeat(32))).toBe('/api/v1/settings/logo?v=abababababababab');
  });
});
