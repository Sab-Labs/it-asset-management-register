import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import {
  ButtonLink,
  DataTable,
  EmptyState,
  Inline,
  PageHeader,
  Pagination,
  TextLink,
} from '@/design-system';
import { formatDate } from '@/features/assets/asset-format';
import { AccessDenied } from '@/features/shared/access-denied';
import { describeReminder, ExpiryBadge } from '@/features/warranty/warranty-format';
import type { AmcItem, Page, WarrantyItem } from '@/lib/api-types';
import { pageData } from '@/lib/page-data';
import { readPage, readParam, toQuery } from '@/lib/query';
import type { SearchParams } from '@/lib/query';
import { serverGet } from '@/lib/server-api';

export const metadata: Metadata = { title: 'Warranty and AMC · IT Asset Management Register' };

const VIEWS = [
  { key: 'expiring', label: 'Warranties expiring', api: '/warranties/expiring', state: 'expiring' },
  { key: 'expired', label: 'Warranties expired', api: '/warranties/expiring', state: 'expired' },
  { key: 'amc-due', label: 'AMC renewals due', api: '/amc/expiring', state: 'due' },
  { key: 'amc-expired', label: 'AMC expired', api: '/amc/expiring', state: 'expired' },
] as const;

type ViewSpec = (typeof VIEWS)[number];

function readView(params: SearchParams): ViewSpec {
  const value = readParam(params, 'view');
  return VIEWS.find((view) => view.key === value) ?? VIEWS[0];
}

const hrefFor = (view: ViewSpec, page?: number): string =>
  `/warranty${toQuery({ view: view.key, page })}`;

const apiPath = (view: ViewSpec, page: number): string =>
  `${view.api}${toQuery({ state: view.state, page, pageSize: 20 })}`;

function assetLink(asset: { readonly id: string; readonly assetTag: string }): ReactNode {
  return <TextLink href={`/assets/${asset.id}`}>{asset.assetTag}</TextLink>;
}

/** REQ Module 9: warranties and AMC contracts reaching the reminder intervals, or past them. */
export default async function WarrantyPage({
  searchParams,
}: {
  readonly searchParams: Promise<SearchParams>;
}): Promise<ReactNode> {
  const params = await searchParams;
  const view = readView(params);
  const page = readPage(params);
  const body =
    view.api === '/amc/expiring' ? await amcSection(view, page) : await warrantySection(view, page);
  if (body === null) return <AccessDenied />;

  return (
    <>
      <PageHeader
        title="Warranty and AMC"
        description="Reminders follow the intervals in the organization settings."
      />
      <nav aria-label="Warranty views">
        <Inline>
          {VIEWS.map((option) => (
            <ButtonLink
              key={option.key}
              href={hrefFor(option)}
              variant={option.key === view.key ? 'primary' : 'secondary'}
            >
              {option.label}
            </ButtonLink>
          ))}
        </Inline>
      </nav>
      {body}
    </>
  );
}

function listOf<Item>(
  view: ViewSpec,
  data: Page<Item>,
  table: (items: readonly Item[]) => ReactNode,
): ReactNode {
  return (
    <>
      {data.items.length === 0 ? (
        <EmptyState title="Nothing to show" description={`No items in "${view.label}".`} />
      ) : (
        table(data.items)
      )}
      <Pagination
        page={data.page}
        totalPages={data.totalPages}
        totalItems={data.totalItems}
        hrefFor={(target) => hrefFor(view, target)}
      />
    </>
  );
}

async function warrantySection(view: ViewSpec, page: number): Promise<ReactNode | null> {
  const data = pageData(await serverGet<Page<WarrantyItem>>(apiPath(view, page)));
  if (data === null) return null;
  return listOf(view, data, (items) => (
    <DataTable
      caption={view.label}
      rows={items}
      rowKey={(item) => item.asset.id}
      columns={[
        { header: 'Asset', cell: (item) => assetLink(item.asset) },
        { header: 'Name', cell: (item) => item.asset.name },
        { header: 'Provider', cell: (item) => item.warrantyProvider ?? '—' },
        { header: 'Ends', cell: (item) => formatDate(item.warrantyEndDate) },
        { header: 'Status', cell: (item) => <ExpiryBadge expiry={item.expiry} /> },
        { header: 'Reminder', cell: (item) => describeReminder(item.expiry), muted: true },
      ]}
    />
  ));
}

async function amcSection(view: ViewSpec, page: number): Promise<ReactNode | null> {
  const data = pageData(await serverGet<Page<AmcItem>>(apiPath(view, page)));
  if (data === null) return null;
  return listOf(view, data, (items) => (
    <DataTable
      caption={view.label}
      rows={items}
      rowKey={(item) => item.id}
      columns={[
        { header: 'Asset', cell: (item) => assetLink(item.asset) },
        { header: 'Vendor', cell: (item) => item.vendor },
        { header: 'Reference', cell: (item) => item.contractReference },
        { header: 'Ends', cell: (item) => formatDate(item.endDate) },
        { header: 'Status', cell: (item) => <ExpiryBadge expiry={item.expiry} /> },
        { header: 'Reminder', cell: (item) => describeReminder(item.expiry), muted: true },
      ]}
    />
  ));
}
