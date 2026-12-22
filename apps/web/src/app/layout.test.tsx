import { isValidElement } from 'react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import RootLayout, { metadata } from './layout';

const jar = vi.hoisted(() => ({ theme: undefined as string | undefined }));

vi.mock('next/headers', () => ({
  cookies: () =>
    Promise.resolve({
      get: (name: string) =>
        name === 'itam_theme' && jar.theme !== undefined ? { name, value: jar.theme } : undefined,
    }),
}));

interface ElementProps {
  readonly lang?: string;
  readonly 'data-theme'?: string;
  readonly children?: ReactNode;
}

async function renderHtml(children: ReactNode = null): Promise<ElementProps> {
  const html = await RootLayout({ children });
  if (!isValidElement<ElementProps>(html)) throw new Error('the layout rendered no element');
  expect(html.type).toBe('html');
  return html.props;
}

beforeEach(() => {
  jar.theme = undefined;
});

describe('root layout', () => {
  it('wraps every page in an English document body', async () => {
    const page = <p>Page body</p>;

    const html = await renderHtml(page);

    expect(html.lang).toBe('en');
    const body = html.children;
    expect(isValidElement<ElementProps>(body)).toBe(true);
    if (!isValidElement<ElementProps>(body)) return;
    expect(body.type).toBe('body');
    expect(body.props.children).toBe(page);
  });

  it.each(['light', 'dark'])('sends the page already in the chosen theme (%s)', async (theme) => {
    jar.theme = theme;

    expect((await renderHtml())['data-theme']).toBe(theme);
  });

  it.each([undefined, 'blue', 'system'])('uses Light when the cookie is %j', async (theme) => {
    jar.theme = theme;

    expect((await renderHtml())['data-theme']).toBe('light');
  });

  it('names the application for the browser', () => {
    expect(metadata.title).toBe('IT Asset Management Register');
  });
});
