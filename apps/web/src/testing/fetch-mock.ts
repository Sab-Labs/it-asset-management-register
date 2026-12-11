import { vi } from 'vitest';

export interface RecordedCall {
  readonly url: string;
  readonly method: string;
  readonly body: unknown;
  /** A multipart form, when one was sent instead of JSON. */
  readonly form?: FormData;
}

/** Replaces fetch with one that answers with the given responses in order and records calls. */
export function mockFetchSequence(
  ...responses: readonly { readonly status: number; readonly body?: unknown }[]
): { readonly calls: RecordedCall[] } {
  const calls: RecordedCall[] = [];
  let index = 0;
  const fetchMock = vi.fn<typeof fetch>((input, init) => {
    const text = typeof init?.body === 'string' ? init.body : undefined;
    calls.push({
      url: String(input),
      method: init?.method ?? 'GET',
      body: text === undefined ? undefined : JSON.parse(text),
      ...(init?.body instanceof FormData ? { form: init.body } : {}),
    });
    const next = responses[Math.min(index, responses.length - 1)] ?? { status: 500 };
    index += 1;
    return Promise.resolve(
      new Response(next.body === undefined ? null : JSON.stringify(next.body), {
        status: next.status,
      }),
    );
  });
  vi.stubGlobal('fetch', fetchMock);
  return { calls };
}

export const apiError = (code: string): { code: string; message: string; traceId: string } => ({
  code,
  message: `API says ${code}`,
  traceId: 'trace-test',
});
