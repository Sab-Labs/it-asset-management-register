import type { ReactNode } from 'react';
import { ButtonLink, DownloadLink, Inline, Text } from '@/design-system';
import { hasAnyPermission } from '@/lib/navigation';
import { EXPORT_LIMIT, exportHref } from './asset-export';

export interface AssetListActionsProps {
  readonly permissions: readonly string[];
  readonly filters: Readonly<Record<string, string | undefined>>;
  /** How many assets the filters match, so an export the API would refuse is not offered. */
  readonly totalItems: number;
}

/** Register and export, each shown only to callers the API would let through. */
export function AssetListActions({
  permissions,
  filters,
  totalItems,
}: AssetListActionsProps): ReactNode {
  const canManage = hasAnyPermission(permissions, ['assets.manage']);
  const canExport = hasAnyPermission(permissions, ['assets.export']);
  if (!canManage && !canExport) return null;
  return (
    <Inline>
      {canExport && totalItems <= EXPORT_LIMIT ? (
        <DownloadLink href={exportHref(filters)}>Export CSV</DownloadLink>
      ) : null}
      {canExport && totalItems > EXPORT_LIMIT ? (
        <Text muted>Narrow the filters to 5,000 assets or fewer to export.</Text>
      ) : null}
      {canManage ? (
        <ButtonLink href="/assets/new" variant="primary">
          Register asset
        </ButtonLink>
      ) : null}
    </Inline>
  );
}
