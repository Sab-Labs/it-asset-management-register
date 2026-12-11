import type { AssetCategory, Page } from '@/lib/api-types';
import { serverGet } from '@/lib/server-api';

/** Active categories for the registration form, with their custom field definitions. */
export async function activeCategories(): Promise<readonly AssetCategory[]> {
  const result = await serverGet<Page<AssetCategory>>(
    '/asset-categories?isActive=true&pageSize=100&sortBy=name',
  );
  return result.ok ? result.data.items : [];
}
