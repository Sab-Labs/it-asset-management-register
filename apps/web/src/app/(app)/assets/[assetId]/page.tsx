import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { Card, DataTable, DetailList, EmptyState, Stack, Text, TextLink } from '@/design-system';
import { AssetDocuments } from '@/features/assets/asset-documents';
import { AssetForm } from '@/features/assets/asset-form';
import {
  CONDITION_LABELS,
  formatDate,
  formatMoney,
  STATUS_LABELS,
} from '@/features/assets/asset-format';
import { AssetStatusBadge } from '@/features/assets/asset-status-badge';
import { AssetStatusPanel } from '@/features/assets/asset-status-panel';
import { AllocateForm } from '@/features/assignments/allocate-form';
import { AssignmentActions } from '@/features/assignments/assignment-actions';
import { todayIn } from '@/features/assignments/assignment-format';
import { AssignmentStatusBadge } from '@/features/assignments/assignment-status-badge';
import {
  departmentOptions,
  employeeOptions,
  locationOptions,
  withCurrent,
} from '@/features/master-data/options';
import { RecordHeader } from '@/features/master-data/record-header';
import { AccessDenied } from '@/features/shared/access-denied';
import type {
  Asset,
  AssetCategory,
  AssetDocument,
  AssetHistoryEntry,
  OrganizationSettings,
} from '@/lib/api-types';
import { hasAnyPermission } from '@/lib/navigation';
import { pageData } from '@/lib/page-data';
import { formatDateTime } from '@/lib/query';
import { serverGet } from '@/lib/server-api';
import { requireCurrentUser } from '@/lib/session';

export const metadata: Metadata = { title: 'Asset · IT Asset Management Register' };

function text(value: string | null): string {
  return value ?? '—';
}

export default async function AssetPage({
  params,
}: {
  readonly params: Promise<{ readonly assetId: string }>;
}): Promise<ReactNode> {
  const { assetId } = await params;
  const apiPath = `/assets/${encodeURIComponent(assetId)}`;
  const user = await requireCurrentUser();
  // An asset outside a Department Manager's scope comes back as 404, like a missing one.
  const asset = pageData(await serverGet<Asset>(apiPath));
  if (asset === null) return <AccessDenied />;
  // Holders who see the asset only because they hold it do not see its documents (ALC-4).
  const canSeeDocuments = hasAnyPermission(user.permissions, [
    'assets.read',
    'assets.read.department',
  ]);
  const [history, settings, documents] = await Promise.all([
    serverGet<AssetHistoryEntry[]>(`${apiPath}/history`),
    serverGet<OrganizationSettings>('/settings'),
    canSeeDocuments ? serverGet<AssetDocument[]>(`${apiPath}/documents`) : null,
  ]);
  const currency = settings.ok ? settings.data.currency : 'USD';
  const canManage = hasAnyPermission(user.permissions, ['assets.manage']);
  const canAllocate = hasAnyPermission(user.permissions, ['assignments.manage']);
  const today = todayIn(settings.ok ? settings.data.timeZone : 'UTC');
  const customEntries = Object.entries(asset.customValues);

  return (
    <>
      <RecordHeader
        title={asset.name}
        description={`Asset ${asset.assetTag}`}
        backHref="/assets"
        backLabel="Back to assets"
        justCreated={false}
      />
      <Card title="Details">
        <DetailList
          items={[
            { label: 'Asset tag', value: asset.assetTag },
            { label: 'Status', value: <AssetStatusBadge status={asset.status} /> },
            { label: 'Category', value: asset.category.name },
            { label: 'Condition', value: CONDITION_LABELS[asset.condition] },
            { label: 'Manufacturer', value: text(asset.manufacturer) },
            { label: 'Model', value: text(asset.model) },
            { label: 'Serial number', value: text(asset.serialNumber) },
            { label: 'Purchase date', value: formatDate(asset.purchaseDate) },
            { label: 'Purchase cost', value: formatMoney(asset.purchaseCost, currency) },
            { label: 'Vendor', value: text(asset.vendor) },
            { label: 'Invoice number', value: text(asset.invoiceNumber) },
            { label: 'Warranty start', value: formatDate(asset.warrantyStartDate) },
            { label: 'Warranty end', value: formatDate(asset.warrantyEndDate) },
            { label: 'AMC details', value: text(asset.amcDetails) },
            { label: 'Location', value: asset.location?.name ?? '—' },
            { label: 'Department', value: asset.department?.name ?? '—' },
            { label: 'Description', value: text(asset.description) },
            { label: 'Remarks', value: text(asset.remarks) },
            ...customEntries.map(([key, value]) => ({
              label: key,
              value: typeof value === 'boolean' ? (value ? 'Yes' : 'No') : String(value),
            })),
            { label: 'Registered', value: formatDateTime(asset.createdAt) },
          ]}
        />
      </Card>
      <Card title="Assignment" description="Who holds the asset, and at what stage.">
        <AssignmentPanel
          asset={asset}
          canAllocate={canAllocate}
          today={today}
          userEmployeeId={user.employee?.id}
        />
      </Card>
      {canManage ? (
        <Stack>
          <Card title="Status" description="Mark the asset lost or found, with a reason.">
            <AssetStatusPanel asset={asset} />
          </Card>
          <Card
            title="Edit asset"
            description="The tag, category and status cannot be edited here."
          >
            <EditForm asset={asset} />
          </Card>
        </Stack>
      ) : null}
      {documents === null ? null : (
        <Card
          title="Documents"
          description="Files stay quarantined, and cannot be downloaded, until they pass a malware scan."
        >
          <AssetDocuments
            assetId={asset.id}
            documents={documents.ok ? documents.data : []}
            canManage={canManage}
          />
        </Card>
      )}
      <Card title="History">
        {!history.ok || history.data.length === 0 ? (
          <EmptyState title="No history" description="Status changes appear here." />
        ) : (
          <DataTable
            caption="Status history"
            rows={history.data}
            rowKey={(entry) => `${entry.createdAt}-${entry.toStatus}`}
            columns={[
              { header: 'When', cell: (entry) => formatDateTime(entry.createdAt) },
              {
                header: 'Change',
                cell: (entry) =>
                  entry.fromStatus === null
                    ? `Registered as ${STATUS_LABELS[entry.toStatus]}`
                    : `${STATUS_LABELS[entry.fromStatus]} → ${STATUS_LABELS[entry.toStatus]}`,
              },
              { header: 'Reason', cell: (entry) => text(entry.reason) },
              { header: 'By', cell: (entry) => text(entry.actorEmail), muted: true },
            ]}
          />
        )}
      </Card>
    </>
  );
}

/** Loads the choices the edit form needs; the asset's own category keeps its field definitions. */
async function EditForm({ asset }: { readonly asset: Asset }): Promise<ReactNode> {
  const [category, locations, departments] = await Promise.all([
    serverGet<AssetCategory>(`/asset-categories/${encodeURIComponent(asset.category.id)}`),
    locationOptions(),
    departmentOptions(),
  ]);
  return (
    <AssetForm
      asset={asset}
      categories={category.ok ? [category.data] : []}
      locations={withCurrent(locations, asset.location)}
      departments={withCurrent(departments, asset.department)}
    />
  );
}

/** The open assignment, or the allocation form when the asset is Available (REQ Module 6). */
async function AssignmentPanel({
  asset,
  canAllocate,
  today,
  userEmployeeId,
}: {
  readonly asset: Asset;
  readonly canAllocate: boolean;
  readonly today: string;
  readonly userEmployeeId: string | undefined;
}): Promise<ReactNode> {
  const current = asset.currentAssignment;
  if (current !== null) {
    return (
      <Stack>
        <DetailList
          items={[
            {
              label: 'Held by',
              value: `${current.employee.fullName} (${current.employee.employeeCode})`,
            },
            { label: 'Stage', value: <AssignmentStatusBadge status={current.status} /> },
            {
              label: 'Record',
              value: (
                <TextLink href={`/assignments/${current.id}`}>Open allocation record</TextLink>
              ),
            },
          ]}
        />
        <AssignmentActions
          assignmentId={current.id}
          status={current.status}
          canApprove={false}
          canAcknowledge={userEmployeeId === current.employee.id}
          canCancel={canAllocate}
        />
      </Stack>
    );
  }
  if (!canAllocate) return <Text muted>Not allocated.</Text>;
  if (asset.status !== 'available') {
    return <Text muted>Only an Available asset can be allocated.</Text>;
  }
  // SOD-1: the allocator is left out of the choices; the API refuses it anyway.
  return (
    <AllocateForm
      assetId={asset.id}
      employees={await employeeOptions(userEmployeeId)}
      today={today}
    />
  );
}
