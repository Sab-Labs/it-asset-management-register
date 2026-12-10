import type { ReactNode } from 'react';
import { Badge, Inline } from '@/design-system';
import type { User } from '@/lib/api-types';

export function UserStatusBadges({ user }: { readonly user: User }): ReactNode {
  return (
    <Inline>
      {user.isActive ? <Badge tone="success">Active</Badge> : <Badge>Inactive</Badge>}
      {user.isLocked ? <Badge tone="danger">Locked</Badge> : null}
      {user.mustChangePassword ? <Badge tone="warning">Password change due</Badge> : null}
    </Inline>
  );
}
