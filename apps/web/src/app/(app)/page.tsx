import type { ReactNode } from 'react';
import {
  Alert,
  BarChart,
  Card,
  DashboardGrid,
  DataTable,
  Disclosure,
  EmptyState,
  PageHeader,
  PurchaseTrend,
  RankedBars,
  Section,
  Stack,
  StatGrid,
  StatTile,
  StatusRing,
  Text,
} from '@/design-system';
import { formatDate, formatMoney } from '@/features/assets/asset-format';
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
    <Card title="Open maintenance requests" description="Requests not yet completed, by stage.">
      <StatGrid size="compact" inCard>
        <StatTile size="compact" label="Open" value={maintenance.open} />
        <StatTile size="compact" label="Assigned" value={maintenance.assigned} />
        <StatTile size="compact" label="In progress" value={maintenance.inProgress} />
        <StatTile size="compact" label="Pending parts" value={maintenance.pendingParts} />
        {maintenance.assignedToMe === null ? null : (
          <StatTile size="compact" label="Assigned to me" value={maintenance.assignedToMe} />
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
        <PurchaseTrend data={procurementBars(dashboard)} />
        {procurement.costIncluded ? (
          <Disclosure summary="Show purchase cost by month">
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
          </Disclosure>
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

/** The four figures the dashboard leads with, then the rest in a quieter row. */
function Summary({ summary }: { readonly summary: Dashboard['summary'] }): ReactNode {
  const percent = new Intl.NumberFormat('en-GB', { style: 'percent', maximumFractionDigits: 1 });
  const share = (value: number) => `${percent.format(value / summary.total)} of total assets`;
  return (
    <DashboardGrid variant="metrics">
      <StatGrid size="primary">
        <StatTile
          size="primary"
          icon="box"
          label="Total assets"
          value={summary.total}
          hint="Across all statuses"
        />
        <StatTile
          size="primary"
          icon="handoff"
          label="Assigned"
          value={summary.assigned}
          hint={share(summary.assigned)}
        />
        <StatTile
          size="primary"
          icon="wrench"
          label="In maintenance"
          value={summary.maintenance}
          hint={share(summary.maintenance)}
        />
        <StatTile
          size="primary"
          icon="shield"
          label="Warranty expiring"
          value={summary.warrantyExpiring}
          hint="Within the reminder window"
          {...(summary.warrantyExpiring > 0
            ? { alert: { tone: 'attention', text: 'Renew or replace soon' } }
            : {})}
        />
      </StatGrid>
      <StatGrid size="compact">
        <StatTile size="compact" label="Available" value={summary.available} />
        <StatTile size="compact" label="Retired" value={summary.retired} />
        <StatTile
          size="compact"
          label="Lost or damaged"
          value={summary.lostOrDamaged}
          {...(summary.lostOrDamaged > 0
            ? { alert: { tone: 'attention', text: 'Needs follow-up' } }
            : {})}
        />
        <StatTile
          size="compact"
          label="Warranty expired"
          value={summary.warrantyExpired}
          {...(summary.warrantyExpired > 0
            ? { alert: { tone: 'critical', text: 'Out of warranty' } }
            : {})}
        />
      </StatGrid>
    </DashboardGrid>
  );
}

function Figures({ dashboard }: { readonly dashboard: Dashboard }): ReactNode {
  return (
    <Stack gap="lg">
      <Summary summary={dashboard.summary} />
      <DashboardGrid variant="overview">
        <Procurement dashboard={dashboard} />
        <Card title="Asset status" description="All assets by lifecycle stage.">
          <StatusRing data={statusBars(dashboard)} />
        </Card>
      </DashboardGrid>
      <DashboardGrid variant="health">
        <Card title="Warranty" description="Time remaining on warranties for assets in service.">
          <BarChart title="Warranty time left" data={warrantyBars(dashboard)} valueLabel="Assets" />
        </Card>
        {dashboard.maintenance === null ? null : (
          <MaintenancePanel maintenance={dashboard.maintenance} />
        )}
      </DashboardGrid>
      <Section title="Breakdowns">
        <DashboardGrid variant="groups">
          <Card title="By category" description="Assets in service by type.">
            <RankedBars title="Assets by category" data={groupBars(dashboard.byCategory)} />
          </Card>
          <Card title="By department" description="Assets in service by department.">
            <RankedBars title="Assets by department" data={groupBars(dashboard.byDepartment)} />
          </Card>
          <Card title="By location" description="Assets in service by site.">
            <RankedBars title="Assets by location" data={groupBars(dashboard.byLocation)} />
          </Card>
        </DashboardGrid>
      </Section>
    </Stack>
  );
}

/** The dashboard (REQ Module 2, US-61): figures within the caller's asset scope (DSH-1). */
export default async function DashboardPage(): Promise<ReactNode> {
  const user = await requireCurrentUser();
  const result = await serverGet<Dashboard>('/dashboard');
  // An account with no employee record has no name, so the part of the email before the @ stands in.
  const emailName = user.email.split('@')[0] ?? user.email;
  const name = user.employee?.fullName ?? emailName.charAt(0).toUpperCase() + emailName.slice(1);
  const title = `Welcome, ${name}`;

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
        description={`${SCOPE_DESCRIPTIONS[dashboard.scope]} as of ${formatDate(dashboard.asOf)}.`}
      />
      {dashboard.summary.total === 0 ? (
        <Stack gap="lg">
          <EmptyState
            title="No assets to show"
            description="Figures appear here once assets are registered within your view."
          />
          {/* Repair work can still be open with no assets in view, such as for a technician. */}
          {dashboard.maintenance === null ? null : (
            <MaintenancePanel maintenance={dashboard.maintenance} />
          )}
        </Stack>
      ) : (
        <Figures dashboard={dashboard} />
      )}
    </>
  );
}
