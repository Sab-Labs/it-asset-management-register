import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import {
  Button,
  ButtonLink,
  DataTable,
  EmptyState,
  Field,
  FilterActions,
  FilterBar,
  FilterGrow,
  Input,
  PageHeader,
  Pagination,
  Select,
  TextLink,
} from '@/design-system';
import { formatDate } from '@/features/assets/asset-format';
import {
  LICENCE_STATE_LABELS,
  LICENCE_TYPE_LABELS,
  LicenceStateBadge,
} from '@/features/licences/licence-format';
import { RegisterSections } from '@/features/licences/register-sections';
import { AccessDenied } from '@/features/shared/access-denied';
import type { Page, SoftwareLicense } from '@/lib/api-types';
import { hasAnyPermission } from '@/lib/navigation';
import { pageData } from '@/lib/page-data';
import { readPage, readParam, toQuery } from '@/lib/query';
import type { SearchParams } from '@/lib/query';
import { serverGet } from '@/lib/server-api';
import { requireCurrentUser } from '@/lib/session';

export const metadata: Metadata = { title: 'Software licences · IT Asset Management Register' };

const PATH = '/assets/licences';

function ChoiceFilter({
  label,
  name,
  value,
  choices,
}: {
  readonly label: string;
  readonly name: string;
  readonly value: string | undefined;
  readonly choices: Readonly<Record<string, string>>;
}): ReactNode {
  return (
    <Field label={label}>
      {(control) => (
        <Select {...control} name={name} defaultValue={value ?? ''}>
          <option value="">Any</option>
          {Object.entries(choices).map(([key, text]) => (
            <option key={key} value={key}>
              {text}
            </option>
          ))}
        </Select>
      )}
    </Field>
  );
}

/** The software licences section of the asset register (LIC-1). */
export default async function LicencesPage({
  searchParams,
}: {
  readonly searchParams: Promise<SearchParams>;
}): Promise<ReactNode> {
  const query = await searchParams;
  const user = await requireCurrentUser();
  const filters = {
    search: readParam(query, 'search'),
    type: readParam(query, 'type'),
    state: readParam(query, 'state'),
  };
  const filtered = Object.values(filters).some((value) => value !== undefined);
  const data = pageData(
    await serverGet<Page<SoftwareLicense>>(
      `/software-licenses${toQuery({ ...filters, page: readPage(query), pageSize: 20 })}`,
    ),
  );
  if (data === null) return <AccessDenied />;

  return (
    <>
      <PageHeader
        title="Assets"
        description="Software licences: who holds a seat, how many are free, and when each expires."
        actions={
          hasAnyPermission(user.permissions, ['licenses.manage']) ? (
            <ButtonLink href={`${PATH}/new`} variant="primary">
              Add licence
            </ButtonLink>
          ) : null
        }
      />
      <RegisterSections current="licences" permissions={user.permissions} />
      <FilterBar method="get" aria-label="Filter licences">
        <FilterGrow>
          <Field label="Search">
            {(control) => (
              <Input
                {...control}
                name="search"
                type="search"
                defaultValue={filters.search}
                maxLength={100}
                placeholder="Name, publisher or vendor"
              />
            )}
          </Field>
        </FilterGrow>
        <ChoiceFilter label="Type" name="type" value={filters.type} choices={LICENCE_TYPE_LABELS} />
        <ChoiceFilter
          label="State"
          name="state"
          value={filters.state}
          choices={LICENCE_STATE_LABELS}
        />
        <FilterActions>
          <Button type="submit" variant="secondary">
            Apply
          </Button>
          {filtered ? (
            <ButtonLink href={PATH} variant="ghost">
              Clear filters
            </ButtonLink>
          ) : null}
        </FilterActions>
      </FilterBar>
      {data.items.length === 0 ? (
        <EmptyState
          title="No software licences"
          description={
            filtered ? 'Nothing matches these filters.' : 'No licences have been added yet.'
          }
        />
      ) : (
        <DataTable
          caption="Software licences"
          rows={data.items}
          rowKey={(licence) => licence.id}
          columns={[
            {
              header: 'Name',
              cell: (licence) => <TextLink href={`${PATH}/${licence.id}`}>{licence.name}</TextLink>,
            },
            { header: 'Publisher', cell: (licence) => licence.publisher ?? '—', muted: true },
            { header: 'Type', cell: (licence) => LICENCE_TYPE_LABELS[licence.type], muted: true },
            {
              header: 'Seats used',
              cell: (licence) => `${String(licence.usedSeats)} / ${String(licence.totalSeats)}`,
            },
            { header: 'Expires', cell: (licence) => formatDate(licence.expiryDate) },
            { header: 'State', cell: (licence) => <LicenceStateBadge state={licence.state} /> },
          ]}
        />
      )}
      <Pagination
        page={data.page}
        totalPages={data.totalPages}
        totalItems={data.totalItems}
        hrefFor={(target) => `${PATH}${toQuery({ ...filters, page: target })}`}
      />
    </>
  );
}
