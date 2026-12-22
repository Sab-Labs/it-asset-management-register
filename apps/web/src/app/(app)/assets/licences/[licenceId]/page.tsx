import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import {
  Card,
  DataTable,
  DetailList,
  Pagination,
  RecordAside,
  RecordLayout,
  RecordMain,
  Stack,
  Text,
  TextLink,
} from '@/design-system';
import type { Column } from '@/design-system';
import { formatDate, formatMoney } from '@/features/assets/asset-format';
import { AssignSeatForm } from '@/features/licences/assign-seat-form';
import { LicenceStatusAction, ReleaseSeatButton } from '@/features/licences/licence-actions';
import { LicenceForm } from '@/features/licences/licence-form';
import {
  LICENCE_TYPE_LABELS,
  LicenceStateBadge,
  seatBlocker,
} from '@/features/licences/licence-format';
import { employeeOptions } from '@/features/master-data/options';
import { RecordHeader } from '@/features/master-data/record-header';
import { AccessDenied } from '@/features/shared/access-denied';
import type { LicenseSeat, OrganizationSettings, Page, SoftwareLicense } from '@/lib/api-types';
import { hasAnyPermission } from '@/lib/navigation';
import { pageData } from '@/lib/page-data';
import { formatDateTime, readPage, toQuery } from '@/lib/query';
import type { SearchParams } from '@/lib/query';
import { serverGet } from '@/lib/server-api';
import { requireCurrentUser } from '@/lib/session';

export const metadata: Metadata = { title: 'Software licence · IT Asset Management Register' };

const HOLDER: Column<LicenseSeat> = {
  header: 'Employee',
  strong: true,
  cell: (seat) => `${seat.employee.fullName} (${seat.employee.employeeCode})`,
};
const ASSIGNED: Column<LicenseSeat> = {
  header: 'Assigned',
  cell: (seat) => formatDateTime(seat.assignedAt),
};

/** One list of holders, with page links only when it has more than one page. */
function SeatTable({
  caption,
  empty,
  data,
  columns,
  hrefFor,
}: {
  readonly caption: string;
  readonly empty: string;
  readonly data: Page<LicenseSeat>;
  readonly columns: readonly Column<LicenseSeat>[];
  readonly hrefFor: (page: number) => string;
}): ReactNode {
  if (data.totalItems === 0) return <Text muted>{empty}</Text>;
  // Releasing the last holder on a page leaves that page past the end.
  if (data.items.length === 0) {
    return <TextLink href={hrefFor(data.totalPages)}>Go to the last page</TextLink>;
  }
  return (
    <Stack>
      <DataTable caption={caption} rows={data.items} rowKey={(seat) => seat.id} columns={columns} />
      {data.totalPages > 1 ? (
        <Pagination
          page={data.page}
          totalPages={data.totalPages}
          totalItems={data.totalItems}
          hrefFor={hrefFor}
        />
      ) : null}
    </Stack>
  );
}

export default async function LicencePage({
  params,
  searchParams,
}: {
  readonly params: Promise<{ readonly licenceId: string }>;
  readonly searchParams: Promise<SearchParams>;
}): Promise<ReactNode> {
  const { licenceId } = await params;
  const query = await searchParams;
  const user = await requireCurrentUser();
  const apiPath = `/software-licenses/${encodeURIComponent(licenceId)}`;
  const licence = pageData(await serverGet<SoftwareLicense>(apiPath));
  if (licence === null) return <AccessDenied />;

  const canManage = hasAnyPermission(user.permissions, ['licenses.manage']);
  const blocker = seatBlocker(licence);
  const page = readPage(query);
  const pastPage = readPage({ page: query['pastPage'] });
  const seatsPath = (status: 'current' | 'past', target: number): string =>
    `${apiPath}/seats${toQuery({ status, page: target, pageSize: 20 })}`;
  const [currentReply, pastReply, settings, employees] = await Promise.all([
    serverGet<Page<LicenseSeat>>(seatsPath('current', page)),
    serverGet<Page<LicenseSeat>>(seatsPath('past', pastPage)),
    serverGet<OrganizationSettings>('/settings'),
    // SOD-1: nobody assigns a seat to themselves, so their own record is not offered.
    canManage && blocker === null ? employeeOptions(user.employee?.id) : [],
  ]);
  const current = pageData(currentReply);
  const past = pageData(pastReply);
  if (current === null || past === null) return <AccessDenied />;
  const currency = settings.ok ? settings.data.currency : 'USD';
  const text = (value: string | null): string => value ?? '—';
  const hrefFor = (pages: { readonly page: number; readonly pastPage: number }): string =>
    `/assets/licences/${licence.id}${toQuery(pages)}`;

  return (
    <>
      <RecordHeader
        title={licence.name}
        description="Software licence"
        backHref="/assets/licences"
        backLabel="Back to licences"
        justCreated={false}
      />
      <RecordLayout>
        <RecordMain>
          <Card
            title="Current holders"
            description={`${String(licence.usedSeats)} of ${String(licence.totalSeats)} in use`}
          >
            <SeatTable
              caption="Current holders"
              empty="Nobody holds a seat."
              data={current}
              columns={[
                HOLDER,
                ASSIGNED,
                ...(canManage
                  ? [
                      {
                        header: 'Action',
                        cell: (seat: LicenseSeat) => (
                          <ReleaseSeatButton licenceId={licence.id} seat={seat} />
                        ),
                      },
                    ]
                  : []),
              ]}
              hrefFor={(target) => hrefFor({ page: target, pastPage })}
            />
          </Card>
          {canManage ? (
            <Card title="Assign a seat">
              {blocker === null ? (
                <AssignSeatForm licenceId={licence.id} employees={employees} />
              ) : (
                <Text muted>{blocker}</Text>
              )}
            </Card>
          ) : null}
          <Card title="Past holders">
            <SeatTable
              caption="Past holders"
              empty="No seat has been released."
              data={past}
              columns={[
                HOLDER,
                ASSIGNED,
                { header: 'Released', cell: (seat) => formatDateTime(seat.releasedAt) },
              ]}
              hrefFor={(target) => hrefFor({ page, pastPage: target })}
            />
          </Card>
          {canManage && !licence.isClosed ? (
            <Card title="Edit licence" collapsible>
              {/* The key starts the form afresh from the saved copy after each change. */}
              <LicenceForm key={licence.updatedAt} licence={licence} />
            </Card>
          ) : null}
        </RecordMain>
        <RecordAside>
          <Card title="Details">
            <DetailList
              items={[
                { label: 'State', value: <LicenceStateBadge state={licence.state} /> },
                { label: 'Type', value: LICENCE_TYPE_LABELS[licence.type] },
                { label: 'Publisher', value: text(licence.publisher) },
                { label: 'Vendor', value: text(licence.vendor) },
                { label: 'Starts', value: formatDate(licence.startDate) },
                { label: 'Expires', value: formatDate(licence.expiryDate) },
                { label: 'Cost', value: formatMoney(licence.cost, currency) },
                { label: 'Invoice number', value: text(licence.invoiceNumber) },
                { label: 'Licence key location', value: text(licence.keyReference) },
                { label: 'Notes', value: text(licence.notes) },
              ]}
            />
          </Card>
          {canManage ? (
            <Card title={licence.isClosed ? 'Reopen' : 'Close'}>
              <LicenceStatusAction licence={licence} />
            </Card>
          ) : null}
        </RecordAside>
      </RecordLayout>
    </>
  );
}
