export type SearchParams = Record<string, string | string[] | undefined>;

/** The first value of a query parameter, trimmed; empty values count as absent. */
export function readParam(params: SearchParams, key: string): string | undefined {
  const raw = params[key];
  const value = (Array.isArray(raw) ? raw[0] : raw)?.trim();
  return value === undefined || value === '' ? undefined : value;
}

/** A page number from the URL, defaulting to 1 for anything that is not a positive integer. */
export function readPage(params: SearchParams): number {
  const value = readParam(params, 'page');
  if (value === undefined || !/^\d{1,6}$/.test(value)) return 1;
  const page = Number(value);
  return page >= 1 ? page : 1;
}

/** Builds "?a=1&b=2" from defined values only, or "" when there are none. */
export function toQuery(values: Readonly<Record<string, string | number | undefined>>): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(values)) {
    if (value !== undefined && value !== '') query.set(key, String(value));
  }
  const text = query.toString();
  return text === '' ? '' : `?${text}`;
}

export function formatDateTime(value: string | null): string {
  if (value === null) return 'Never';
  return new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short' }).format(
    new Date(value),
  );
}
