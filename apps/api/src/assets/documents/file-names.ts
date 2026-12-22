const MAX_NAME_LENGTH = 200;
const FALLBACK_NAME = 'document';
// Bidirectional marks and overrides, which can disguise a name such as "invoice[RLO]fdp.exe".
const DIRECTION_MARKS = new Set([
  0x200e, 0x200f, 0x202a, 0x202b, 0x202c, 0x202d, 0x202e, 0x2066, 0x2067, 0x2068, 0x2069,
]);

/** Drops control characters and direction marks (T51, T52). */
function withoutUnsafeCharacters(value: string): string {
  // Code points, not code units, so a character outside the BMP is kept or dropped whole.
  return Array.from(value)
    .filter((character) => {
      const code = character.codePointAt(0) ?? 0;
      return code >= 0x20 && code !== 0x7f && !DIRECTION_MARKS.has(code);
    })
    .join('');
}

/** The name shown to users: last path part only, no control or direction characters. */
export function displayName(raw: string): string {
  const lastPart = raw.split(/[\\/]/).pop() ?? '';
  const cleaned = withoutUnsafeCharacters(lastPart).trim();
  if (cleaned === '' || /^\.+$/.test(cleaned)) return FALLBACK_NAME;
  return cleaned.slice(0, MAX_NAME_LENGTH);
}

/**
 * The plain form keeps printable ASCII only; the RFC 5987 form carries the real name,
 * percent-encoded.
 */
function dispositionHeader(type: 'attachment' | 'inline', name: string): string {
  // Outside printable ASCII, plus the quote, backslash and semicolon that end the value.
  const ascii = name.replace(/[^\x20-\x7e]|["\\;]/g, '_');
  const encoded = encodeURIComponent(name).replace(
    /['()*]/g,
    (character) => `%${character.charCodeAt(0).toString(16).toUpperCase()}`,
  );
  return `${type}; filename="${ascii}"; filename*=UTF-8''${encoded}`;
}

/** Downloads are always attachments, so stored content never runs in the browser. */
export function contentDisposition(name: string): string {
  return dispositionHeader('attachment', name);
}

/**
 * Only for clean PNG or JPEG images (DOC-6); the caller also sends a CSP that forbids
 * everything, so even an image opened on its own runs nothing.
 */
export function inlineDisposition(name: string): string {
  return dispositionHeader('inline', name);
}
