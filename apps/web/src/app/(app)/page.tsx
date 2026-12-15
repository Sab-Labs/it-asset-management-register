import type { ReactNode } from 'react';
import {
  Alert,
  BarChart,
  Card,
  Columns,
  DataTable,
  EmptyState,
  PageHeader,
  Stack,
  StatGrid,
  StatTile,
  Text,
} from '@/design-system';
import { formatMoney } from '@/features/assets/asset-format';
import {
  SCOPE_DESCRIPTIONS,
  groupBars,
  monthLabel,
  procurementBars,
  statusBars,
  warrantyBars,
} from '@/features/dashboard/dashboard-format';
import { AccessDenied } from '@/features/shared/access-denied';
import type { Dashboard } from '@/lib/api-types';
import { pageData } from '@/lib/page-data';
import { serverGet } from '@/lib/server-api';
import { requireCurrentUser } from '@/lib/session';

function MaintenancePanel({
  maintenance,
}: {
  readonly maintenance: NonNullable<Dashboard['maintenance']>;
}): ReactNode {
  return (
    <Card title="Open maintenance requests">
      <StatGrid>
        <StatTile label="Open" value={maintenance.open} />
        <StatTile label="Assigned" value={maintenance.assigned} />
        <StatTile label="In progress" value={maintenance.inProgress} />
        <StatTile label="Pending parts" value={maintenance.pendingParts} />
        {maintenance.assignedToMe === null ? null : (
          <StatTile label="Assigned to me" value={maintenance.assignedToMe} />
        )}
      </StatGrid>
    </Card>
  );
}

function Procurement({ dashboard }: { readonly dashboard: Dashboard }): ReactNode {
  const { procurement } = dashboard;
  return (
    <Card title="Monthly procurement" description="Assets bought in the last 12 months.">
      <Stack>
        <BarChart
          title="Assets bought per month"
          data={procurementBars(dashboard)}
          valueLabel="Assets"
        />
        {procurement.costIncluded ? (
          <DataTable
            caption="Purchase cost per month"
            columns={[
              { header: 'Month', cell: (row) => monthLabel(row.month) },
              { header: 'Assets', cell: (row) => row.count },
              {
                header: 'Purchase cost',
                cell: (row) => formatMoney(row.totalCost, dashboard.currency),
              },
            ]}
            rows={procurement.months}
            rowKey={(row) => row.month}
          />
        ) : null}
        {procurement.withoutPurchaseDate === 0 ? null : (
          <Text muted>
            {procurement.withoutPurchaseDate} asset(s) have no purchase date and are not shown.
          </Text>
        )}
      </Stack>
    </Card>
  );
}

function Figures({ dashboard }: { readonly dashboard: Dashboard }): ReactNode {
  const { summary } = dashboard;
  return (
    <Stack gap="lg">
      <StatGrid>
        <StatTile label="Total assets" value={summary.total} />
        <StatTile label="Available" value={summary.available} />
        <StatTile label="Assigned" value={summary.assigned} />
        <StatTile label="In maintenance" value={summary.maintenance} />
        <StatTile label="Retired" value={summary.retired} />
        <StatTile label="Lost or damaged" value={summary.lostOrDamaged} />
        <StatTile
          label="Warranty expiring"
          value={summary.warrantyExpiring}
          hint="Within the reminder window"
        />
        <StatTile label="Warranty expired" value={summary.warrantyExpired} />
      </StatGrid>
      <Columns>
        <Card title="Asset status">
          <BarChart title="Assets by status" data={statusBars(dashboard)} valueLabel="Assets" />
        </Card>
        <Card title="Warranty" description="Assets in service by time left on their warranty.">
          <BarChart title="Warranty time left" data={warrantyBars(dashboard)} valueLabel="Assets" />
        </Card>
        <Card title="By category" description="Assets in service.">
          <BarChart
            title="Assets by category"
            data={groupBars(dashboard.byCategory)}
            valueLabel="Assets"
          />
        </Card>
        <Card title="By department" description="Assets in service.">
          <BarChart
            title="Assets by department"
            data={groupBars(dashboard.byDepartment)}
            valueLabel="Assets"
          />
        </Card>
        <Card title="By location" description="Assets in service.">
          <BarChart
            title="Assets by location"
            data={groupBars(dashboard.byLocation)}
            valueLabel="Assets"
          />
        </Card>
      </Columns>
      <Procurement dashboard={dashboard} />
    </Stack>
  );
}

/** The dashboard (REQ Module 2, US-61): figures within the caller's asset scope (DSH-1). */
export default async function DashboardPage(): Promise<ReactNode> {
  const user = await requireCurrentUser();
  const result = await serverGet<Dashboard>('/dashboard');
  const title = `Welcome, ${user.employee?.fullName ?? user.email}`;

  // The welcome stays usable when only the figures fail to load.
  if (!result.ok && result.error.status >= 500) {
    return (
      <>
        <PageHeader title={title} />
        <Alert tone="danger" title="The dashboard could not be loaded.">
          Try again in a moment.
        </Alert>
      </>
    );
  }
  const dashboard = pageData(result);
  if (dashboard === null) {
    return (
      <>
        <PageHeader title={title} />
        <AccessDenied />
      </>
    );
  }
  return (
    <>
      <PageHeader
        title={title}
        description={`${SCOPE_DESCRIPTIONS[dashboard.scope]} As of ${dashboard.asOf}.`}
      />
      <Stack gap="lg">
        {dashboard.summary.total === 0 ? (
          <EmptyState
            title="No assets to show"
            description="Figures appear here once assets are registered within your view."
          />
        ) : (
          <Figures dashboard={dashboard} />
        )}
        {dashboard.maintenance === null ? null : (
          <MaintenancePanel maintenance={dashboard.maintenance} />
        )}
      </Stack>
    </>
  );
}
