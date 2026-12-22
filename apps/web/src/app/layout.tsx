import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import type { ReactNode } from 'react';
import { THEME_COOKIE, parseThemePreference } from '@/design-system';
import './globals.css';

export const metadata: Metadata = {
  title: 'IT Asset Management Register',
  description: 'Centralized register for IT assets across their lifecycle.',
};

interface RootLayoutProps {
  readonly children: ReactNode;
}

export default async function RootLayout({ children }: RootLayoutProps): Promise<ReactNode> {
  // The theme is part of the first response, so a page never appears in the wrong one.
  const preference = parseThemePreference((await cookies()).get(THEME_COOKIE)?.value);
  return (
    <html lang="en" data-theme={preference}>
      <body>{children}</body>
    </html>
  );
}
