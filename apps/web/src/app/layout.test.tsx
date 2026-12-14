import { isValidElement } from 'react';
import type { ReactNode } from 'react';
import { describe, expect, it } from 'vitest';
import RootLayout, { metadata } from './layout';

interface ElementProps {
  readonly lang?: string;
  readonly children?: ReactNode;
}

describe('root layout', () => {
  it('wraps every page in an English document body', () => {
    const page = <p>Page body</p>;

    const html = RootLayout({ children: page });

    expect(isValidElement<ElementProps>(html)).toBe(true);
    if (!isValidElement<ElementProps>(html)) return;
    expect(html.type).toBe('html');
    expect(html.props.lang).toBe('en');
    const body = html.props.children;
    expect(isValidElement<ElementProps>(body)).toBe(true);
    if (!isValidElement<ElementProps>(body)) return;
    expect(body.type).toBe('body');
    expect(body.props.children).toBe(page);
  });

  it('names the application for the browser', () => {
    expect(metadata.title).toBe('IT Asset Management Register');
  });
});
