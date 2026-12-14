import type { ReactNode } from 'react';
import { Card, DataTable, DetailList, Stack, Text } from '@/design-system';
import { formatDate, formatMoney } from '@/features/assets/asset-format';
import type { AssetWarranty } from '@/lib/api-types';
import { AmcContractForm } from './amc-contract-form';
import { ExpiryBadge } from './warranty-format';

export interface AssetWarrantyCardProps {
  readonly assetId: string;
  readonly data: AssetWarranty;
  readonly currency: string;
  /** warranty.manage: may add and edit AMC contracts. */
  readonly canManage: boolean;
}

/** REQ Module 9 on the asset page: the warranty, then every AMC contract, newest first. */
export function AssetWarrantyCard({
  assetId,
  data,
  currency,
  canManage,
}: AssetWarrantyCardProps): ReactNode {
  const { warranty, contracts } = data;
  return (
    <Card
      title="Warranty and AMC"
      description="Expiry is counted from today in the organization's time zone."
    >
      <Stack>
        <DetailList
          items={[
            { label: 'Warranty status', value: <ExpiryBadge expiry={warranty.expiry} /> },
            { label: 'Provider', value: warranty.provider ?? '—' },
            { label: 'Reference', value: warranty.reference ?? '—' },
            { label: 'Starts', value: formatDate(warranty.startDate) },
            { label: 'Ends', value: formatDate(warranty.endDate) },
          ]}
        />
        {contracts.length === 0 ? (
          <Text muted>No AMC contracts recorded.</Text>
        ) : (
          <DataTable
            caption="AMC contracts"
            rows={contracts}
            rowKey={(contract) => contract.id}
            columns={[
              { header: 'Reference', cell: (contract) => contract.contractReference },
              { header: 'Vendor', cell: (contract) => contract.vendor },
              {
                header: 'Period',
                cell: (contract) =>
                  `${formatDate(contract.startDate)} – ${formatDate(contract.endDate)}`,
              },
              { header: 'Cost', cell: (contract) => formatMoney(contract.cost, currency) },
              { header: 'Status', cell: (contract) => <ExpiryBadge expiry={contract.expiry} /> },
            ]}
          />
        )}
        {canManage ? (
          <Stack>
            <AmcContractForm assetId={assetId} />
            {contracts.map((contract) => (
              <AmcContractForm key={contract.id} assetId={assetId} contract={contract} />
            ))}
          </Stack>
        ) : null}
      </Stack>
    </Card>
  );
}
