import type { ReactNode } from 'react';
import { Badge, Card, DataTable, DetailList, Stack, Text } from '@/design-system';
import { formatDate, formatMoney } from '@/features/assets/asset-format';
import type { AssetDepreciation, DepreciationMissing } from '@/lib/api-types';
import { DepreciationForm } from './depreciation-form';

const MISSING_LABELS: Record<DepreciationMissing, string> = {
  purchaseCost: 'purchase cost',
  purchaseDate: 'purchase date',
  usefulLifeYears: 'useful life',
};

export interface DepreciationCardProps {
  readonly depreciation: AssetDepreciation;
  readonly currency: string;
  readonly canManage: boolean;
}

/** FUN-14: straight-line depreciation by full months, calculated by the API on read. */
export function DepreciationCard({
  depreciation,
  currency,
  canManage,
}: DepreciationCardProps): ReactNode {
  const money = (amount: string | null): string => formatMoney(amount, currency);
  return (
    <Card title="Depreciation" description="Straight-line, counted in full months.">
      <Stack>
        {depreciation.configured ? (
          <>
            <DetailList
              items={[
                {
                  label: 'Useful life',
                  value: `${String(depreciation.usefulLifeYears)} years`,
                },
                { label: 'Residual value', value: money(depreciation.residualValue) },
                { label: 'Annual depreciation', value: money(depreciation.annualDepreciation) },
                {
                  label: 'Accumulated depreciation',
                  value: money(depreciation.accumulatedDepreciation),
                },
                {
                  label: 'Book value',
                  value: (
                    <>
                      {money(depreciation.bookValue)}{' '}
                      {depreciation.fullyDepreciated === true ? (
                        <Badge tone="neutral">Fully depreciated</Badge>
                      ) : null}
                    </>
                  ),
                },
                {
                  label: 'Period',
                  value: `${formatDate(depreciation.startDate)} to ${formatDate(depreciation.endDate)}`,
                },
                { label: 'As of', value: formatDate(depreciation.asOf) },
              ]}
            />
            <DataTable
              caption="Depreciation schedule"
              rows={depreciation.schedule}
              rowKey={(row) => String(row.year)}
              columns={[
                { header: 'Year', cell: (row) => String(row.year) },
                {
                  header: 'Period',
                  cell: (row) => `${formatDate(row.startDate)} to ${formatDate(row.endDate)}`,
                  muted: true,
                },
                { header: 'Depreciation', cell: (row) => money(row.depreciation) },
                { header: 'Closing book value', cell: (row) => money(row.closingBookValue) },
              ]}
            />
          </>
        ) : (
          <Text muted>
            {`Figures appear once the ${depreciation.missing
              .map((field) => MISSING_LABELS[field])
              .join(', ')} ${depreciation.missing.length === 1 ? 'is' : 'are'} recorded.`}
          </Text>
        )}
        {canManage ? <DepreciationForm depreciation={depreciation} currency={currency} /> : null}
      </Stack>
    </Card>
  );
}
