import type { ReactNode } from 'react';
import { SectionLinks } from '@/design-system';
import { hasAnyPermission } from '@/lib/navigation';

export interface RegisterSectionsProps {
  readonly current: 'assets' | 'licences';
  readonly permissions: readonly string[];
}

/** The two sections of the asset register, for people who can open both (LIC-1). */
export function RegisterSections({ current, permissions }: RegisterSectionsProps): ReactNode {
  if (!hasAnyPermission(permissions, ['licenses.read'])) return null;
  return (
    <SectionLinks
      label="Asset register sections"
      links={[
        { href: '/assets', label: 'IT assets', isCurrent: current === 'assets' },
        {
          href: '/assets/licences',
          label: 'Software licences',
          isCurrent: current === 'licences',
        },
      ]}
    />
  );
}
