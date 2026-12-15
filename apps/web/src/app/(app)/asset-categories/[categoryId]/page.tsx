import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { Card, DetailList, Stack } from '@/design-system';
import { CategoryForm } from '@/features/master-data/category-form';
import { initialValues } from '@/features/master-data/form-spec';
import { ActiveBadge } from '@/features/master-data/list-page';
import { RecordHeader } from '@/features/master-data/record-header';
import { CATEGORY_FIELDS } from '@/features/master-data/resources';
import { RecordStatusPanel } from '@/features/master-data/status-panel';
import { AccessDenied } from '@/features/shared/access-denied';
import type { AssetCategory } from '@/lib/api-types';
import { hasAnyPermission } from '@/lib/navigation';
import { pageData } from '@/lib/page-data';
import { formatDateTime, readParam } from '@/lib/query';
import type { SearchParams } from '@/lib/query';
import { serverGet } from '@/lib/server-api';
import { requireCurrentUser } from '@/lib/session';

export const metadata: Metadata = { title: 'Asset category · IT Asset Management Register' };

interface CategoryPageProps {
  readonly params: Promise<{ readonly categoryId: string }>;
  readonly searchParams: Promise<SearchParams>;
}

export default async function CategoryPage({
  params,
  searchParams,
}: CategoryPageProps): Promise<ReactNode> {
  const { categoryId } = await params;
  const apiPath = `/asset-categories/${encodeURIComponent(categoryId)}`;
  const user = await requireCurrentUser();
  const canManage = hasAnyPermission(user.permissions, ['admin.categories.manage']);
  const category = pageData(await serverGet<AssetCategory>(apiPath));
  if (category === null) return <AccessDenied />;
  const customFields = category.customFieldDefinitions
    .map((field) => `${field.label} (${field.type}${field.required ? ', required' : ''})`)
    .join('; ');

  return (
    <>
      <RecordHeader
        title={category.name}
        description={`Asset category ${category.code}${category.isSystem ? ' · default' : ''}`}
        backHref="/asset-categories"
        backLabel="Back to categories"
        justCreated={readParam(await searchParams, 'created') === '1'}
      />
      <Card title="Details">
        <DetailList
          items={[
            { label: 'Code', value: category.code },
            { label: 'Status', value: <ActiveBadge isActive={category.isActive} /> },
            { label: 'Description', value: category.description ?? '—' },
            { label: 'Custom fields', value: customFields === '' ? 'None' : customFields },
            {
              label: 'Default useful life',
              value:
                category.defaultUsefulLifeYears === null
                  ? 'Not set'
                  : `${String(category.defaultUsefulLifeYears)} years`,
            },
            {
              label: 'Default residual value',
              value:
                category.defaultResidualPercent === null
                  ? 'Not set'
                  : `${category.defaultResidualPercent}% of cost`,
            },
            { label: 'Last changed', value: formatDateTime(category.updatedAt) },
          ]}
        />
      </Card>
      {canManage ? (
        <Stack gap="lg">
          <Card title="Edit">
            <CategoryForm
              fields={CATEGORY_FIELDS}
              initial={initialValues(CATEGORY_FIELDS, { ...category })}
              initialCustomFields={category.customFieldDefinitions}
              initialDefaults={{
                usefulLifeYears: category.defaultUsefulLifeYears,
                residualPercent: category.defaultResidualPercent,
              }}
              mode="update"
              apiPath={apiPath}
              expectedUpdatedAt={category.updatedAt}
              submitLabel="Save changes"
            />
          </Card>
          <RecordStatusPanel
            apiPath={apiPath}
            recordLabel={category.name}
            isActive={category.isActive}
            expectedUpdatedAt={category.updatedAt}
            deactivateNote="It can no longer be chosen for new assets. Existing records keep it."
          />
        </Stack>
      ) : null}
    </>
  );
}
