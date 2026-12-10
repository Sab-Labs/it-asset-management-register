'use client';

import type { ReactNode } from 'react';
import { Alert, Button, Stack } from '@/design-system';

interface ErrorPageProps {
  readonly error: Error & { readonly digest?: string };
  readonly reset: () => void;
}

/** Shows only a reference id, never the error's message or stack. */
export default function ErrorPage({ error, reset }: ErrorPageProps): ReactNode {
  return (
    <Stack>
      <Alert tone="danger" title="This page could not be loaded">
        Try again in a moment.
        {error.digest === undefined ? null : ` Reference: ${error.digest}.`}
      </Alert>
      <div>
        <Button variant="secondary" onClick={reset}>
          Try again
        </Button>
      </div>
    </Stack>
  );
}
