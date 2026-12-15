import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import {
  Alert,
  Badge,
  Button,
  DataTable,
  EmptyState,
  Field,
  FilterBar,
  Input,
  PageHeader,
  Pagination,
  Select,
  TextLink,
} from '@/design-system';
import {
  AUDIT_FILTERS,
  OUTCOME_OPTIONS,
  actorLabel,
  auditLogHref,
  isReversedRange,
  targetLabel,
} from '@/features/audit-log/audit-log-format';
import type { AuditFilters } from '@/features/audit-log/audit-log-format';
import { AccessDenied } from '@/features/shared/access-denied';
import type { AuditLogEntry, Page } from '@/lib/api-types';
import { pageData } from '@/lib/page-data';
import { formatDateTime, readPage, readParam, toQuery } from '@/lib/query';
import type { SearchParams } from '@/lib/query';
import { serverGet } from '@/lib/server-api';

export const metadata: Metadata = { title: 'Audit log · IT Asset Management Register' };

const PAGE_SIZE = 50;

export default async function AuditLogPage({
  searchParams,
}: {
  readonly searchParams: Promise<SearchParams>;
}): Promise<ReactNode> {
  const query = await searchParams;
  const filters: AuditFilters = {};
  for (const name of AUDIT_FILTERS) filters[name] = readParam(query, name);
  const page = readPage(query);

  // A reversed range is explained here; the API is not asked (AUD-F03).
  const reversed = isReversedRange(filters);
  const response = reversed
    ? null
    : await serverGet<Page<AuditLogEntry>>(
        `/audit-logs${toQuery({ ...filters, page, pageSize: PAGE_SIZE })}`,
      );
  // A filter the API refuses (for example capitals in an action) is explained, not a 404.
  const refused = response !== null && !response.ok && response.error.status === 400;
  const result = response === null || refused ? null : pageData(response);
  if (response !== null && !refused && result === null) return <AccessDenied />;

  return (
    <>
      <PageHeader
        title="Audit log"
        description="Every recorded action, newest first. Entries cannot be changed or deleted."
      />
      <FilterBar method="get" aria-label="Filter the audit log">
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
        <Field label="Actor email">
          {(control) => (
            <Input {...control} name="actor" maxLength={254} defaultValue={filters.actor} />
          )}
        </Field>
        <Field label="Action">
          {(control) => (
            <Input
              {...control}
              name="action"
              maxLength={100}
              placeholder="asset."
              defaultValue={filters.action}
            />
          )}
        </Field>
        <Field label="Target type">
          {(control) => (
            <Input
              {...control}
              name="entityType"
              maxLength={100}
              defaultValue={filters.entityType}
            />
          )}
        </Field>
        <Field label="Target id">
          {(control) => (
            <Input {...control} name="entityId" maxLength={100} defaultValue={filters.entityId} />
          )}
        </Field>
        <Field label="Outcome">
          {(control) => (
            <Select {...control} name="outcome" defaultValue={filters.outcome ?? ''}>
              <option value="">Any</option>
              {OUTCOME_OPTIONS.map(([value, label]) => (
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
      {reversed ? (
        <Alert tone="warning" title="Check the dates">
          The start date must not be after the end date.
        </Alert>
      ) : result === null ? (
        <Alert tone="warning" title="Check the filters">
          Actions and target types use lower-case letters, digits, dots and underscores, such as
          asset.create.
        </Alert>
      ) : result.items.length === 0 ? (
        <EmptyState title="No entries" description="Nothing matches these filters." />
      ) : (
        <>
          <DataTable
            caption="Audit log entries"
            rows={result.items}
            rowKey={(entry) => entry.id}
            columns={[
              {
                header: 'Time',
                cell: (entry: AuditLogEntry) => (
                  <TextLink href={`/audit-log/${entry.id}`}>
                    {formatDateTime(entry.createdAt)}
                  </TextLink>
                ),
              },
              { header: 'Actor', cell: (entry: AuditLogEntry) => actorLabel(entry.actor) },
              { header: 'Action', cell: (entry: AuditLogEntry) => entry.action },
              {
                header: 'Target',
                cell: (entry: AuditLogEntry) => targetLabel(entry.entityType, entry.entityId),
              },
              {
                header: 'Outcome',
                cell: (entry: AuditLogEntry) => (
                  <Badge tone={entry.outcome === 'success' ? 'success' : 'danger'}>
                    {entry.outcome === 'success' ? 'Success' : 'Failure'}
                  </Badge>
                ),
              },
            ]}
          />
          <Pagination
            page={result.page}
            totalPages={result.totalPages}
            totalItems={result.totalItems}
            hrefFor={(target) => auditLogHref(filters, target)}
          />
        </>
      )}
    </>
  );
}
