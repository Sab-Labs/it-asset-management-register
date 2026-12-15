import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';
import {
  Alert,
  Button,
  DataTable,
  DownloadLink,
  EmptyState,
  Field,
  FilterBar,
  Inline,
  Input,
  PageHeader,
  Pagination,
  Select,
  Text,
} from '@/design-system';
import { activeCategories } from '@/features/assets/asset-options';
import { PrintButton } from '@/features/assignments/print-button';
import {
  REPORT_EXPORT_LIMIT,
  REPORT_FILTERS,
  STATUS_OPTIONS,
  formatCell,
  isReversedRange,
  reportExportHref,
  reportHref,
} from '@/features/reports/report-format';
import type { ReportFilters } from '@/features/reports/report-format';
import { filterChoices } from '@/features/reports/report-options';
import { AccessDenied } from '@/features/shared/access-denied';
import type { OrganizationSettings, ReportCell, ReportPage, ReportSummary } from '@/lib/api-types';
import { pageData } from '@/lib/page-data';
import { readPage, readParam, toQuery } from '@/lib/query';
import type { SearchParams } from '@/lib/query';
import { serverGet } from '@/lib/server-api';

export const metadata: Metadata = { title: 'Report · IT Asset Management Register' };

const PAGE_SIZE = 50;

/** Report rows have no id of their own; their position keys them. */
interface NumberedRow {
  readonly index: number;
  readonly cells: Readonly<Record<string, ReportCell>>;
}

interface Choice {
  readonly id: string;
  readonly name: string;
}

function ChoiceFilter({
  label,
  name,
  value,
  choices,
}: {
  readonly label: string;
  readonly name: string;
  readonly value: string | undefined;
  readonly choices: readonly Choice[];
}): ReactNode {
  // Nothing to choose from (for example a list the user may not read): the filter is left out.
  if (choices.length === 0) return null;
  return (
    <Field label={label}>
      {(control) => (
        <Select {...control} name={name} defaultValue={value ?? ''}>
          <option value="">Any</option>
          {choices.map((choice) => (
            <option key={choice.id} value={choice.id}>
              {choice.name}
            </option>
          ))}
        </Select>
      )}
    </Field>
  );
}

export default async function ReportViewPage({
  params,
  searchParams,
}: {
  readonly params: Promise<{ reportId: string }>;
  readonly searchParams: Promise<SearchParams>;
}): Promise<ReactNode> {
  const { reportId } = await params;
  const query = await searchParams;
  const filters: ReportFilters = {};
  for (const name of REPORT_FILTERS) filters[name] = readParam(query, name);
  const page = readPage(query);

  const reports = pageData(await serverGet<ReportSummary[]>('/reports'));
  if (reports === null) return <AccessDenied />;
  const report = reports.find((candidate) => candidate.id === reportId);
  // Unknown, or not one this user may run.
  if (report === undefined) notFound();

  const reversed = isReversedRange(filters);
  const [data, settings, categories, choices] = await Promise.all([
    reversed
      ? null
      : serverGet<ReportPage>(
          `/reports/${encodeURIComponent(report.id)}${toQuery({ ...filters, page, pageSize: PAGE_SIZE })}`,
        ),
    serverGet<OrganizationSettings>('/settings'),
    activeCategories(),
    filterChoices(),
  ]);
  const result = data === null ? null : pageData(data);
  if (data !== null && result === null) return <AccessDenied />;
  const currency = settings.ok ? settings.data.currency : 'USD';
  const canExport = result !== null && result.totalItems > 0;

  return (
    <>
      <PageHeader
        title={report.title}
        description={`The date filter applies to: ${report.dateFilter}.`}
        actions={
          <Inline>
            {canExport && result.totalItems <= REPORT_EXPORT_LIMIT ? (
              <>
                <DownloadLink href={reportExportHref(report.id, filters, 'csv')}>
                  Download CSV
                </DownloadLink>
                <DownloadLink href={reportExportHref(report.id, filters, 'xlsx')}>
                  Download Excel
                </DownloadLink>
              </>
            ) : null}
            {canExport && result.totalItems > REPORT_EXPORT_LIMIT ? (
              <Text muted>Narrow the filters to 5,000 rows or fewer to download.</Text>
            ) : null}
            <PrintButton />
          </Inline>
        }
      />
      <FilterBar method="get" aria-label={`Filter ${report.title}`}>
        <Field label="From">
          {(control) => (
            <Input {...control} name="dateFrom" type="date" defaultValue={filters.dateFrom} />
          )}
        </Field>
        <Field label="To">
          {(control) => (
            <Input {...control} name="dateTo" type="date" defaultValue={filters.dateTo} />
          )}
        </Field>
        <ChoiceFilter
          label="Category"
          name="categoryId"
          value={filters.categoryId}
          choices={categories}
        />
        <ChoiceFilter
          label="Department"
          name="departmentId"
          value={filters.departmentId}
          choices={choices.departments}
        />
        <ChoiceFilter
          label="Location"
          name="locationId"
          value={filters.locationId}
          choices={choices.locations}
        />
        <Field label="Asset status">
          {(control) => (
            <Select {...control} name="status" defaultValue={filters.status ?? ''}>
              <option value="">Any</option>
              {STATUS_OPTIONS.map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Button type="submit" variant="secondary">
          Apply
        </Button>
      </FilterBar>
      {result === null ? (
        <Alert tone="warning" title="Check the dates">
          The start date must not be after the end date.
        </Alert>
      ) : result.rows.length === 0 ? (
        <EmptyState title="No rows" description="Nothing matches these filters." />
      ) : (
        <>
          <DataTable
            caption={report.title}
            rows={result.rows.map((cells, index) => ({ index, cells }))}
            rowKey={(row) => String(row.index)}
            columns={report.columns.map((column) => ({
              header: column.label,
              cell: (row: NumberedRow) =>
                formatCell(column, row.cells[column.key] ?? null, currency),
            }))}
          />
          <Pagination
            page={result.page}
            totalPages={result.totalPages}
            totalItems={result.totalItems}
            hrefFor={(target) => reportHref(report.id, filters, target)}
          />
        </>
      )}
    </>
  );
}
