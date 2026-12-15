import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { DataTable, PageHeader, TextLink } from '@/design-system';
import { reportHref } from '@/features/reports/report-format';
import { AccessDenied } from '@/features/shared/access-denied';
import type { ReportSummary } from '@/lib/api-types';
import { pageData } from '@/lib/page-data';
import { serverGet } from '@/lib/server-api';

export const metadata: Metadata = { title: 'Reports · IT Asset Management Register' };

/** The reports this user may run (RPT-1); the API decides which. */
export default async function ReportsPage(): Promise<ReactNode> {
  const reports = pageData(await serverGet<ReportSummary[]>('/reports'));
  if (reports === null) return <AccessDenied />;
  return (
    <>
      <PageHeader
        title="Reports"
        description="Filter on screen, print, or download as CSV or Excel."
      />
      <DataTable
        caption="Reports"
        rows={reports}
        rowKey={(report) => report.id}
        columns={[
          {
            header: 'Report',
            cell: (report) => <TextLink href={reportHref(report.id, {})}>{report.title}</TextLink>,
          },
          { header: 'Date filter', cell: (report) => report.dateFilter, muted: true },
        ]}
      />
    </>
  );
}
