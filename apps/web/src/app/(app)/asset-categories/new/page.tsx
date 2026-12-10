import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { Card, PageHeader } from '@/design-system';
import { CategoryForm } from '@/features/master-data/category-form';
import { initialValues } from '@/features/master-data/form-spec';
import { CATEGORY_FIELDS } from '@/features/master-data/resources';
import { AccessDenied } from '@/features/shared/access-denied';
import { hasAnyPermission } from '@/lib/navigation';
import { requireCurrentUser } from '@/lib/session';

export const metadata: Metadata = { title: 'New asset category · IT Asset Management Register' };

export default async function NewCategoryPage(): Promise<ReactNode> {
  const user = await requireCurrentUser();
  if (!hasAnyPermission(user.permissions, ['admin.categories.manage'])) return <AccessDenied />;
  return (
    <>
      <PageHeader title="New asset category" />
      <Card>
        <CategoryForm
          fields={CATEGORY_FIELDS}
          initial={initialValues(CATEGORY_FIELDS)}
          initialCustomFields={[]}
          mode="create"
          apiPath="/asset-categories"
          submitLabel="Create category"
        />
      </Card>
    </>
  );
}
