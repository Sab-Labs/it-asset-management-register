import { inspectFile } from '../assets/documents/file-checks';
import { API_PREFIX } from '../app-setup';
import { badRequest } from '../common/app-error';

/** A logo is shown small, so 512 KB is ample; the migration holds the same limit. */
export const MAX_LOGO_BYTES = 512 * 1024;

/**
 * Pixel limits on each side (BRAND-2). The upper one stops a small file that decodes to a huge
 * bitmap in every browser that shows it, signed-out visitors included.
 */
export const MIN_LOGO_SIDE = 16;
export const MAX_LOGO_SIDE = 2048;

export type LogoContentType = 'image/png' | 'image/jpeg';

const VERSION_LENGTH = 16;

interface PixelSize {
  readonly width: number;
  readonly height: number;
}

function refuse(): never {
  throw badRequest(
    'UNSUPPORTED_FILE',
    `Upload a PNG or JPEG logo of at most 512 KB, ${String(MIN_LOGO_SIDE)} to ${String(MAX_LOGO_SIDE)} pixels on each side.`,
  );
}

/** Width and height from the IHDR chunk, which a valid PNG must have first. */
function pngSize(bytes: Buffer): PixelSize | undefined {
  if (bytes.length < 24 || bytes.toString('latin1', 12, 16) !== 'IHDR') return undefined;
  return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
}

// Start-of-frame markers carry the image size; C4 (DHT), C8 (JPG) and CC (DAC) are not frames.
function isFrameMarker(marker: number): boolean {
  return marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
}

/** Walks the segments to the first frame header. Undefined if the scan or the end comes first. */
function jpegSize(bytes: Buffer): PixelSize | undefined {
  let offset = 2;
  while (offset + 4 <= bytes.length) {
    if (bytes.readUInt8(offset) !== 0xff) return undefined;
    const marker = bytes.readUInt8(offset + 1);
    if (marker === 0xff) {
      // Fill byte before a marker.
      offset += 1;
      continue;
    }
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) {
      // Markers without a length.
      offset += 2;
      continue;
    }
    if (marker === 0xda || marker === 0xd9) return undefined;
    const length = bytes.readUInt16BE(offset + 2);
    if (length < 2) return undefined;
    if (isFrameMarker(marker)) {
      if (offset + 9 > bytes.length) return undefined;
      return { height: bytes.readUInt16BE(offset + 5), width: bytes.readUInt16BE(offset + 7) };
    }
    offset += 2 + length;
  }
  return undefined;
}

function withinLimits(size: PixelSize | undefined): boolean {
  return (
    size !== undefined &&
    [size.width, size.height].every((side) => side >= MIN_LOGO_SIDE && side <= MAX_LOGO_SIDE)
  );
}

/**
 * Raster images only, judged by their structure with the same checks as asset images (DOC-1).
 * SVG is never accepted: it can carry script and the logo is shown to signed-out visitors.
 */
export function inspectLogo(bytes: Buffer): { contentType: LogoContentType } {
  if (bytes.length === 0 || bytes.length > MAX_LOGO_BYTES) refuse();
  let contentType: string;
  try {
    ({ contentType } = inspectFile(bytes, 'image'));
  } catch {
    refuse();
  }
  const isPng = contentType === 'image/png';
  if (!withinLimits(isPng ? pngSize(bytes) : jpegSize(bytes))) refuse();
  return { contentType: isPng ? 'image/png' : 'image/jpeg' };
}

/** The public address of the logo; the version changes with its content so caches refresh. */
export function logoUrl(sha256: string): string {
  return `/${API_PREFIX}/settings/logo?v=${sha256.slice(0, VERSION_LENGTH)}`;
}
