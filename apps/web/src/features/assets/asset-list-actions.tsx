import type { ReactNode } from 'react';
import { ButtonLink, DownloadLink, Text } from '@/design-system';
import { hasAnyPermission } from '@/lib/navigation';
import { EXPORT_LIMIT, exportHref } from './asset-export';

/** Register an asset, for callers the API would let do it. */
export function RegisterAssetAction({
  permissions,
}: {
  readonly permissions: readonly string[];
}): ReactNode {
  if (!hasAnyPermission(permissions, ['assets.manage'])) return null;
  return (
    <ButtonLink href="/assets/new" variant="primary">
      Register asset
    </ButtonLink>
  );
}

export interface AssetExportActionProps {
  readonly permissions: readonly string[];
  readonly filters: Readonly<Record<string, string | undefined>>;
  /** How many assets the filters match, so an export the API would refuse is not offered. */
  readonly totalItems: number;
}

/** Export the filtered list, shown only to callers the API would let through. */
export function AssetExportAction({
  permissions,
  filters,
  totalItems,
}: AssetExportActionProps): ReactNode {
  if (!hasAnyPermission(permissions, ['assets.export'])) return null;
  if (totalItems > EXPORT_LIMIT) {
    return <Text muted>Narrow the filters to 5,000 assets or fewer to export.</Text>;
  }
  return <DownloadLink href={exportHref(filters)}>Export CSV</DownloadLink>;
}
