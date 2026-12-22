import type { ReactNode } from 'react';
import { Picture } from '@/design-system';
import type { IconName } from '@/design-system';
import type { Asset } from '@/lib/api-types';

/** The seeded categories; one an administrator adds is drawn as a box. */
const CATEGORY_ICONS: ReadonlyMap<string, IconName> = new Map<string, IconName>([
  ['LAPTOP', 'laptop'],
  ['DESKTOP', 'desktop'],
  ['MONITOR', 'monitor'],
  ['PRINTER', 'printer'],
  ['SERVER', 'server'],
  ['NETWORK_SWITCH', 'networkSwitch'],
  ['ROUTER', 'router'],
  ['FIREWALL', 'shield'],
  ['STORAGE_DEVICE', 'drive'],
  ['MOBILE_PHONE', 'phone'],
  ['TABLET', 'tablet'],
  ['UPS', 'battery'],
  ['ACCESSORIES', 'keyboard'],
  ['SOFTWARE_LICENSE', 'scroll'],
]);

export function assetIcon(categoryCode: string): IconName {
  return CATEGORY_ICONS.get(categoryCode) ?? 'box';
}

/** What the asset looks like: its photo, or the icon of its category (DOC-7). */
export function AssetPicture({
  asset,
  size = 'sm',
}: {
  readonly asset: Pick<Asset, 'id' | 'name' | 'category' | 'photoDocumentId'>;
  readonly size?: 'sm' | 'lg';
}): ReactNode {
  return (
    <Picture
      src={
        asset.photoDocumentId === null
          ? undefined
          : `/api/v1/assets/${encodeURIComponent(asset.id)}/documents/${asset.photoDocumentId}/view`
      }
      alt={`Photo of ${asset.name}`}
      icon={assetIcon(asset.category.code)}
      size={size}
    />
  );
}
