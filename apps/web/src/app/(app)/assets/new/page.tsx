import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { Card, PageHeader } from '@/design-system';
import { AssetForm } from '@/features/assets/asset-form';
import { activeCategories } from '@/features/assets/asset-options';
import { departmentOptions, locationOptions } from '@/features/master-data/options';
import { AccessDenied } from '@/features/shared/access-denied';
import { hasAnyPermission } from '@/lib/navigation';
import { requireCurrentUser } from '@/lib/session';

export const metadata: Metadata = { title: 'Register asset · IT Asset Management Register' };

export default async function NewAssetPage(): Promise<ReactNode> {
  const user = await requireCurrentUser();
  if (!hasAnyPermission(user.permissions, ['assets.manage'])) return <AccessDenied />;
  const [categories, locations, departments] = await Promise.all([
    activeCategories(),
    locationOptions(),
    departmentOptions(),
  ]);
  return (
    <>
      <PageHeader title="Register asset" description="The tag is generated when you save." />
      <Card>
        <AssetForm categories={categories} locations={locations} departments={departments} />
      </Card>
    </>
  );
}
