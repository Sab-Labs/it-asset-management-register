import { render } from '@testing-library/react';
import { Children, Fragment, cloneElement, isValidElement } from 'react';
import type { ReactElement, ReactNode } from 'react';
import { vi } from 'vitest';
import type { CurrentUser, Page } from '@/lib/api-types';

/**
 * Test support for the server pages in src/app (CC-05). A page is an async function: call it
 * with its params, await the element, and render it. API reads are answered by path, and
 * redirect() / notFound() throw a NavigationSignal the test can assert on.
 *
 * Each page test file wires the Next modules once:
 *   vi.mock('next/navigation', async () => (await import('@/testing/page-harness')).navigation);
 *   vi.mock('next/headers', async () => (await import('@/testing/page-harness')).headers);
 *   vi.mock('next/link', async () => (await import('@/testing/page-harness')).link);
 */

export class NavigationSignal extends Error {
  constructor(
    readonly kind: 'redirect' | 'notFound',
    readonly to?: string,
  ) {
    super(kind === 'redirect' ? `redirect to ${to ?? ''}` : 'not found');
  }
}

export const router = {
  push: vi.fn(),
  replace: vi.fn(),
  refresh: vi.fn(),
  back: vi.fn(),
  prefetch: vi.fn(),
};

export const navigation = {
  redirect: (to: string): never => {
    throw new NavigationSignal('redirect', to);
  },
  notFound: (): never => {
    throw new NavigationSignal('notFound');
  },
  useRouter: () => router,
  usePathname: () => '/',
  useSearchParams: () => new URLSearchParams(),
};

export const headers = {
  cookies: () => Promise.resolve({ toString: () => 'access_token=synthetic-test-token' }),
};

export const link = {
  default: ({ href, children, ...rest }: { href: string; children?: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
  useLinkStatus: () => ({ pending: false }),
};

const REPLY = Symbol('reply');

interface Reply {
  readonly [REPLY]: true;
  readonly status: number;
  readonly body: unknown;
}

/** A non-200 API answer, for example reply(403, apiError('FORBIDDEN')). */
export function reply(status: number, body?: unknown): Reply {
  return { [REPLY]: true, status, body };
}

function isReply(value: unknown): value is Reply {
  return typeof value === 'object' && value !== null && REPLY in value;
}

/**
 * Answers server reads by API path (after /api/v1). A key with a query string matches only that
 * query; a key without one matches the path with any query. Unmatched reads answer 500, so a
 * page reading something the test did not expect fails loudly.
 */
export function mockApi(routes: Readonly<Record<string, unknown>>): { readonly paths: string[] } {
  const paths: string[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn<typeof fetch>((input) => {
      const url = new URL(String(input));
      const path = url.pathname.replace(/^\/api\/v1/, '') + url.search;
      paths.push(path);
      const found = routes[path] ?? routes[url.pathname.replace(/^\/api\/v1/, '')];
      const answer = isReply(found)
        ? found
        : found === undefined
          ? reply(500, { code: 'UNMATCHED', message: path, traceId: 'trace-test' })
          : reply(200, found);
      return Promise.resolve(
        new Response(answer.body === undefined ? null : JSON.stringify(answer.body), {
          status: answer.status,
        }),
      );
    }),
  );
  return { paths };
}

/** A synthetic signed-in user holding exactly the given permissions. */
export function userWith(
  permissions: readonly string[],
  employee: CurrentUser['employee'] = {
    id: '00000000-0000-4000-8000-0000000000e1',
    employeeCode: 'E-TEST',
    fullName: 'Test Person',
    departmentId: '00000000-0000-4000-8000-0000000000d1',
    departmentName: 'Testing',
  },
): CurrentUser {
  return {
    id: '00000000-0000-4000-8000-0000000000a1',
    email: 'person@example.test',
    mustChangePassword: false,
    roles: [],
    permissions,
    employee,
  };
}

function isAsyncComponent(type: unknown): type is (props: unknown) => Promise<ReactNode> {
  return typeof type === 'function' && type.constructor.name === 'AsyncFunction';
}

/**
 * Resolves nested async server components, as the Next server does before sending the page,
 * because the test renderer can only render plain elements.
 */
async function resolveServerTree(node: ReactNode): Promise<ReactNode> {
  if (Array.isArray(node)) {
    return Promise.all(node.map((child: ReactNode) => resolveServerTree(child)));
  }
  if (!isValidElement<{ children?: ReactNode }>(node)) return node;
  const element: ReactElement<{ children?: ReactNode }> = node;
  if (isAsyncComponent(element.type)) {
    return resolveServerTree(await element.type(element.props));
  }
  const { children } = element.props;
  if (children === undefined) return element;
  const resolved = await Promise.all(
    Children.toArray(children).map((child) => resolveServerTree(child)),
  );
  return cloneElement(element, undefined, ...resolved);
}

/** Awaits a page, resolves its server components and renders the result. */
export async function renderPage(page: Promise<ReactNode> | ReactNode): Promise<void> {
  render(<Fragment>{await resolveServerTree(await page)}</Fragment>);
}

/** Awaits a page that is expected to leave: returns the redirect target or 'notFound'. */
export async function pageExit(page: Promise<ReactNode>): Promise<string> {
  try {
    await page;
  } catch (thrown: unknown) {
    if (thrown instanceof NavigationSignal) return thrown.to ?? 'notFound';
    throw thrown;
  }
  throw new Error('The page rendered instead of leaving');
}

export const params = <T,>(value: T): Promise<T> => Promise.resolve(value);

/** One page of list results, as the API returns it. */
export const pageOf = <T,>(items: readonly T[]): Page<T> => ({
  items,
  page: 1,
  pageSize: 20,
  totalItems: items.length,
  totalPages: 1,
});
