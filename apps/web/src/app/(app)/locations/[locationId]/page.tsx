import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { Card, Columns, DetailList } from '@/design-system';
import { initialValues } from '@/features/master-data/form-spec';
import { ActiveBadge } from '@/features/master-data/list-page';
import { RecordHeader } from '@/features/master-data/record-header';
import { ResourceForm } from '@/features/master-data/resource-form';
import { LOCATION_FIELDS } from '@/features/master-data/resources';
import { RecordStatusPanel } from '@/features/master-data/status-panel';
import { AccessDenied } from '@/features/shared/access-denied';
import type { Location } from '@/lib/api-types';
import { hasAnyPermission } from '@/lib/navigation';
import { pageData } from '@/lib/page-data';
import { formatDateTime, readParam } from '@/lib/query';
import type { SearchParams } from '@/lib/query';
import { serverGet } from '@/lib/server-api';
import { requireCurrentUser } from '@/lib/session';

export const metadata: Metadata = { title: 'Location · IT Asset Management Register' };

interface LocationPageProps {
  readonly params: Promise<{ readonly locationId: string }>;
  readonly searchParams: Promise<SearchParams>;
}

export default async function LocationPage({
  params,
  searchParams,
}: LocationPageProps): Promise<ReactNode> {
  const { locationId } = await params;
  const apiPath = `/locations/${encodeURIComponent(locationId)}`;
  const user = await requireCurrentUser();
  const canManage = hasAnyPermission(user.permissions, ['admin.locations.manage']);
  const location = pageData(await serverGet<Location>(apiPath));
  if (location === null) return <AccessDenied />;

  return (
    <>
      <RecordHeader
        title={location.name}
        description={`Location ${location.code}`}
        backHref="/locations"
        backLabel="Back to locations"
        justCreated={readParam(await searchParams, 'created') === '1'}
      />
      <Card title="Details">
        <DetailList
          items={[
            { label: 'Code', value: location.code },
            { label: 'Status', value: <ActiveBadge isActive={location.isActive} /> },
            { label: 'Address', value: location.address ?? '—' },
            { label: 'Active employees', value: location.activeEmployeeCount },
            { label: 'Last changed', value: formatDateTime(location.updatedAt) },
          ]}
        />
      </Card>
      {canManage ? (
        <Columns>
          <Card title="Edit">
            <ResourceForm
              fields={LOCATION_FIELDS}
              initial={initialValues(LOCATION_FIELDS, { ...location })}
              mode="update"
              apiPath={apiPath}
              basePath="/locations"
              expectedUpdatedAt={location.updatedAt}
              submitLabel="Save changes"
            />
          </Card>
          <RecordStatusPanel
            apiPath={apiPath}
            recordLabel={location.name}
            isActive={location.isActive}
            expectedUpdatedAt={location.updatedAt}
            deactivateNote="Only possible when no active employees are based here. Its history is kept."
          />
        </Columns>
      ) : null}
    </>
  );
}
