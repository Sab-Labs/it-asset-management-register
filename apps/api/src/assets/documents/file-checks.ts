import { badRequest } from '../../common/app-error';

export const MAX_PDF_BYTES = 10 * 1024 * 1024;
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
/** The largest file the API reads at all; anything bigger is refused with 413 before checks. */
export const MAX_UPLOAD_BYTES = MAX_PDF_BYTES;

export const DOCUMENT_KINDS = ['invoice', 'document', 'image'] as const;
export type DocumentKindCode = (typeof DOCUMENT_KINDS)[number];

export type DocumentContentType = 'application/pdf' | 'image/png' | 'image/jpeg';

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const PNG_END = Buffer.from([
  0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82,
]);
const JPEG_START = Buffer.from([0xff, 0xd8, 0xff]);
const JPEG_END = Buffer.from([0xff, 0xd9]);
const PDF_START = Buffer.from('%PDF-', 'latin1');
const PDF_END = Buffer.from('%%EOF', 'latin1');
const SNIFF_BYTES = 1024;
// Markup a browser or viewer might run if the file were ever rendered (T49).
const MARKUP = /<\s*(?:!doctype|html|script|svg|iframe|object|embed|\?xml)/i;

function refuse(): never {
  throw badRequest('UNSUPPORTED_FILE', 'Upload a PDF, PNG or JPEG file within the size limit.');
}

/** What the bytes are, judged by their structure; the declared type and name are ignored. */
function detect(bytes: Buffer): DocumentContentType | undefined {
  if (bytes.subarray(0, PDF_START.length).equals(PDF_START)) {
    // The end marker must sit near the end, as in every complete PDF.
    return bytes.subarray(-SNIFF_BYTES).includes(PDF_END) ? 'application/pdf' : undefined;
  }
  if (bytes.subarray(0, PNG_SIGNATURE.length).equals(PNG_SIGNATURE)) {
    // Nothing may follow the IEND chunk: appended data is how polyglots hide.
    return bytes.subarray(-PNG_END.length).equals(PNG_END) ? 'image/png' : undefined;
  }
  if (bytes.subarray(0, JPEG_START.length).equals(JPEG_START)) {
    return bytes.subarray(-JPEG_END.length).equals(JPEG_END) ? 'image/jpeg' : undefined;
  }
  return undefined;
}

/** Accepts only allow-listed, well-formed files within their size limit (DOC-1). */
export function inspectFile(
  bytes: Buffer,
  kind: DocumentKindCode,
): { contentType: DocumentContentType } {
  if (bytes.length === 0) refuse();
  const contentType = detect(bytes);
  if (contentType === undefined) refuse();
  if (MARKUP.test(bytes.subarray(0, SNIFF_BYTES).toString('latin1'))) refuse();
  const limit = contentType === 'application/pdf' ? MAX_PDF_BYTES : MAX_IMAGE_BYTES;
  if (bytes.length > limit) refuse();
  if (kind === 'image' && contentType === 'application/pdf') refuse();
  return { contentType };
}
