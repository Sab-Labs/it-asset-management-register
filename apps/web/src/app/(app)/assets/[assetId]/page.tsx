import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import {
  Card,
  DataTable,
  DetailList,
  EmptyState,
  MediaRow,
  RecordAside,
  RecordLayout,
  RecordMain,
  Stack,
  Text,
  TextLink,
} from '@/design-system';
import { AssetDocuments } from '@/features/assets/asset-documents';
import { AssetForm } from '@/features/assets/asset-form';
import {
  CONDITION_LABELS,
  formatDate,
  formatMoney,
  STATUS_LABELS,
} from '@/features/assets/asset-format';
import { AssetPhotoUpload } from '@/features/assets/asset-photo-upload';
import { AssetPicture } from '@/features/assets/asset-picture';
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
import { describeMove, TRANSFER_KIND_LABELS } from '@/features/transfers/transfer-format';
import { TransferForm } from '@/features/transfers/transfer-form';
import { TransferStatusBadge } from '@/features/transfers/transfer-status-badge';
import { MAINTENANCE_PRIORITY_LABELS } from '@/features/maintenance/maintenance-format';
import { MaintenanceStatusBadge } from '@/features/maintenance/maintenance-status-badge';
import { ReportProblemForm } from '@/features/maintenance/report-problem-form';
import { AssetWarrantyCard } from '@/features/warranty/asset-warranty-card';
import { DisposalForm } from '@/features/retirements/disposal-form';
import { DepreciationCard } from '@/features/depreciation/depreciation-card';
import { LifecycleCard } from '@/features/retirements/lifecycle-card';
import { RetireForm } from '@/features/retirements/retire-form';
import {
  DISPOSAL_METHOD_LABELS,
  RETIRABLE_STATUSES,
} from '@/features/retirements/retirement-format';
import type {
  Asset,
  AssetCategory,
  AssetDocument,
  AssetHistoryEntry,
  AssetLifecycle,
  AssetDepreciation,
  AssetRetirement,
  AssetWarranty,
  MaintenanceRequest,
  OrganizationSettings,
  Page,
  Transfer,
  TransferKind,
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
  const canSeeTransfers = hasAnyPermission(user.permissions, [
    'transfers.read',
    'transfers.read.department',
  ]);
  // The warranty views need assets.read; department-scoped readers do not get them.
  const canSeeWarranty = hasAnyPermission(user.permissions, ['assets.read']);
  const canSeeMaintenance = hasAnyPermission(user.permissions, [
    'maintenance.read',
    'maintenance.read.department',
  ]);
  const canSeeDepreciation = hasAnyPermission(user.permissions, ['depreciation.read']);
  const isRetired = asset.status === 'retired';
  const [
    history,
    settings,
    documents,
    transfers,
    warranty,
    maintenance,
    lifecycle,
    retirement,
    depreciation,
  ] = await Promise.all([
    serverGet<AssetHistoryEntry[]>(`${apiPath}/history`),
    serverGet<OrganizationSettings>('/settings'),
    canSeeDocuments ? serverGet<AssetDocument[]>(`${apiPath}/documents`) : null,
    canSeeTransfers
      ? serverGet<Page<Transfer>>(`/transfers?assetId=${encodeURIComponent(asset.id)}&pageSize=20`)
      : null,
    canSeeWarranty ? serverGet<AssetWarranty>(`${apiPath}/warranty`) : null,
    canSeeMaintenance
      ? serverGet<Page<MaintenanceRequest>>(
          `/maintenance-requests?assetId=${encodeURIComponent(asset.id)}&pageSize=20`,
        )
      : null,
    serverGet<AssetLifecycle>(`${apiPath}/lifecycle`),
    isRetired ? serverGet<AssetRetirement>(`${apiPath}/retirement`) : null,
    canSeeDepreciation ? serverGet<AssetDepreciation>(`${apiPath}/depreciation`) : null,
  ]);
  const currency = settings.ok ? settings.data.currency : 'USD';
  const canManage = hasAnyPermission(user.permissions, ['assets.manage']);
  // RTR-3, BR-34: a retired asset takes no further changes, except documents.
  const canChange = !isRetired;
  const canRetire = hasAnyPermission(user.permissions, ['assets.retire']);
  const canAllocate = hasAnyPermission(user.permissions, ['assignments.manage']);
  const canTransfer = canChange && hasAnyPermission(user.permissions, ['transfers.manage']);
  const today = todayIn(settings.ok ? settings.data.timeZone : 'UTC');
  const customEntries = Object.entries(asset.customValues);
  // MNT-5: managers and technicians report for any asset; anyone else for what they hold.
  const isHolder =
    asset.currentAssignment?.status === 'active' &&
    asset.currentAssignment.employee.id === user.employee?.id;
  const canReport =
    canChange &&
    (hasAnyPermission(user.permissions, ['maintenance.manage', 'maintenance.work']) ||
      (isHolder && hasAnyPermission(user.permissions, ['maintenance.request'])));

  return (
    <>
      <RecordHeader
        title={asset.name}
        description={`Asset ${asset.assetTag}`}
        backHref="/assets"
        backLabel="Back to assets"
        justCreated={false}
      />
      <RecordLayout>
        <RecordMain>
          <Card title="Photo">
            <MediaRow media={<AssetPicture asset={asset} size="lg" />}>
              {asset.photoDocumentId === null ? (
                <Text muted>
                  {`No photo yet. The icon shows the category: ${asset.category.name}.`}
                </Text>
              ) : null}
              {canManage ? <AssetPhotoUpload assetId={asset.id} /> : null}
            </MediaRow>
          </Card>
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
                { label: 'Warranty provider', value: text(asset.warrantyProvider) },
                { label: 'Warranty reference', value: text(asset.warrantyReference) },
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
          {canManage && canChange ? (
            <Card
              collapsible
              title="Edit asset"
              description="The tag, category and status cannot be edited here."
            >
              <EditForm asset={asset} />
            </Card>
          ) : null}
          {lifecycle.ok ? <LifecycleCard lifecycle={lifecycle.data} /> : null}
          {maintenance === null && !canReport ? null : (
            <Card title="Maintenance" description="Repair requests for this asset, newest first.">
              <Stack>
                {maintenance === null ? null : !maintenance.ok ||
                  maintenance.data.items.length === 0 ? (
                  <Text muted>No maintenance requests yet.</Text>
                ) : (
                  <DataTable
                    caption="Maintenance requests for this asset"
                    rows={maintenance.data.items}
                    rowKey={(record) => record.id}
                    columns={[
                      {
                        header: 'Problem',
                        cell: (record) => (
                          <TextLink href={`/maintenance/${record.id}`}>
                            {record.issueDescription}
                          </TextLink>
                        ),
                      },
                      {
                        header: 'Priority',
                        cell: (record) => MAINTENANCE_PRIORITY_LABELS[record.priority],
                      },
                      {
                        header: 'Status',
                        cell: (record) => <MaintenanceStatusBadge status={record.status} />,
                      },
                      {
                        header: 'Reported',
                        cell: (record) => formatDateTime(record.createdAt),
                        muted: true,
                      },
                    ]}
                  />
                )}
                {canReport ? <ReportProblemForm assetId={asset.id} /> : null}
              </Stack>
            </Card>
          )}
          {transfers === null ? null : (
            <Card title="Transfers" description="Transfers of this asset, newest first.">
              {!transfers.ok || transfers.data.items.length === 0 ? (
                <Text muted>No transfers yet.</Text>
              ) : (
                <DataTable
                  caption="Transfers of this asset"
                  rows={transfers.data.items}
                  rowKey={(transfer) => transfer.id}
                  columns={[
                    {
                      header: 'Transfer',
                      cell: (transfer) => (
                        <TextLink href={`/transfers/${transfer.id}`}>
                          {TRANSFER_KIND_LABELS[transfer.kind]}
                        </TextLink>
                      ),
                    },
                    { header: 'From', cell: (transfer) => describeMove(transfer).from },
                    { header: 'To', cell: (transfer) => describeMove(transfer).to },
                    {
                      header: 'Status',
                      cell: (transfer) => <TransferStatusBadge status={transfer.status} />,
                    },
                    {
                      header: 'Date',
                      cell: (transfer) => formatDate(transfer.transferDate),
                      muted: true,
                    },
                  ]}
                />
              )}
            </Card>
          )}
          {documents === null ? null : (
            <Card
              title="Documents"
              description="Images are shown here, and files can be downloaded, once they pass a malware scan."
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
        </RecordMain>
        <RecordAside>
          <Card title="Assignment" description="Who holds the asset, and at what stage.">
            <AssignmentPanel
              asset={asset}
              canAllocate={canAllocate}
              today={today}
              userEmployeeId={user.employee?.id}
            />
          </Card>
          {canTransfer ? (
            <Card
              collapsible
              title="Transfer"
              description="Move the asset to another employee, department or location."
            >
              <TransferPanel asset={asset} today={today} userEmployeeId={user.employee?.id} />
            </Card>
          ) : null}
          {warranty === null || !warranty.ok ? null : (
            <AssetWarrantyCard
              assetId={asset.id}
              data={warranty.data}
              currency={currency}
              canManage={canChange && hasAnyPermission(user.permissions, ['warranty.manage'])}
            />
          )}
          {depreciation === null || !depreciation.ok ? null : (
            <DepreciationCard
              depreciation={depreciation.data}
              currency={currency}
              canManage={canChange && hasAnyPermission(user.permissions, ['depreciation.manage'])}
            />
          )}
          {canManage && canChange ? (
            <Card
              collapsible
              title="Status"
              description="Mark the asset lost or found, with a reason."
            >
              <AssetStatusPanel asset={asset} />
            </Card>
          ) : null}
          <RetirementPanel
            asset={asset}
            retirement={retirement !== null && retirement.ok ? retirement.data : null}
            canRetire={canRetire}
            today={today}
            currency={currency}
          />
        </RecordAside>
      </RecordLayout>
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

/**
 * Which transfers the asset allows (TRF-1): a held asset moves to another employee and keeps its
 * holder's department; an unheld one changes department. Any asset can change location.
 */
function transferKinds(asset: Asset): readonly TransferKind[] {
  const current = asset.currentAssignment;
  if (current === null) return ['department', 'location'];
  return current.status === 'active' ? ['employee', 'location'] : ['location'];
}

async function TransferPanel({
  asset,
  today,
  userEmployeeId,
}: {
  readonly asset: Asset;
  readonly today: string;
  readonly userEmployeeId: string | undefined;
}): Promise<ReactNode> {
  const kinds = transferKinds(asset);
  const [employees, departments, locations] = await Promise.all([
    // SOD-1: the requester is left out of the choices; the API refuses it anyway.
    kinds.includes('employee') ? employeeOptions(userEmployeeId) : [],
    kinds.includes('department') ? departmentOptions() : [],
    locationOptions(),
  ]);
  const holderId = asset.currentAssignment?.employee.id;
  return (
    <TransferForm
      assetId={asset.id}
      kinds={kinds}
      options={{
        employee: employees.filter((option) => option.value !== holderId),
        department: departments.filter((option) => option.value !== asset.department?.id),
        location: locations.filter((option) => option.value !== asset.location?.id),
      }}
      today={today}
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

/** FUN-22, RTR-2: the retirement record of a retired asset, or the way to retire one. */
function RetirementPanel({
  asset,
  retirement,
  canRetire,
  today,
  currency,
}: {
  readonly asset: Asset;
  readonly retirement: AssetRetirement | null;
  readonly canRetire: boolean;
  readonly today: string;
  readonly currency: string;
}): ReactNode {
  if (retirement !== null) {
    return (
      <Card title="Retirement" description="Why and when the asset was retired, and how it left.">
        <Stack>
          <DetailList
            items={[
              { label: 'Reason', value: retirement.reason },
              { label: 'Retired on', value: formatDate(retirement.retirementDate) },
              { label: 'Retired by', value: retirement.retiredBy },
              {
                label: 'Disposal method',
                value:
                  retirement.disposalMethod === null
                    ? 'Not recorded yet'
                    : DISPOSAL_METHOD_LABELS[retirement.disposalMethod],
              },
              { label: 'Disposal date', value: formatDate(retirement.disposalDate) },
              { label: 'Disposal value', value: formatMoney(retirement.disposalValue, currency) },
              { label: 'Notes', value: text(retirement.notes) },
            ]}
          />
          {canRetire ? (
            <DisposalForm retirement={retirement} today={today} currency={currency} />
          ) : null}
        </Stack>
      </Card>
    );
  }
  if (!canRetire || asset.status === 'retired') return null;
  const retirable = RETIRABLE_STATUSES.some((status) => status === asset.status);
  return (
    <Card title="Retire" description="Take the asset out of service for good.">
      {retirable ? (
        <RetireForm asset={asset} today={today} currency={currency} />
      ) : (
        <Text muted>Process the asset&apos;s return before retiring it.</Text>
      )}
    </Card>
  );
}
