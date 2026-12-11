'use client';

import type { ReactNode } from 'react';
import { Button } from '@/design-system';

/** Prints the allocation record, so it can be signed or filed (REQ Module 6). */
export function PrintButton(): ReactNode {
  return (
    <Button variant="secondary" onClick={() => window.print()}>
      Print
    </Button>
  );
}
