import type { ReactNode } from 'react';
import { Alert } from '@/design-system';

export function AccessDenied(): ReactNode {
  return (
    <Alert tone="warning" title="You do not have access to this page">
      Ask an administrator if your role should include it.
    </Alert>
  );
}
