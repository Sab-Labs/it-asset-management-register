import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { Card } from '@/design-system';
import { RecordHeader } from '@/features/master-data/record-header';
import { AccessDenied } from '@/features/shared/access-denied';
import { TransferActions } from '@/features/transfers/transfer-actions';
import { TransferRecord } from '@/features/transfers/transfer-record';
import type { Transfer } from '@/lib/api-types';
import { hasAnyPermission } from '@/lib/navigation';
import { pageData } from '@/lib/page-data';
import { serverGet } from '@/lib/server-api';
import { requireCurrentUser } from '@/lib/session';

export const metadata: Metadata = { title: 'Transfer · IT Asset Management Register' };

export default async function TransferPage({
  params,
}: {
  readonly params: Promise<{ readonly transferId: string }>;
}): Promise<ReactNode> {
  const { transferId } = await params;
  const user = await requireCurrentUser();
  // Outside the caller's scope comes back as 404, like a missing record.
  const transfer = pageData(
    await serverGet<Transfer>(`/transfers/${encodeURIComponent(transferId)}`),
  );
  if (transfer === null) return <AccessDenied />;
  const employeeId = user.employee?.id;
  const isReceiver = employeeId !== undefined && employeeId === transfer.toEmployee?.id;
  const canReadAll = hasAnyPermission(user.permissions, [
    'transfers.read',
    'transfers.read.department',
  ]);

  return (
    <>
      <RecordHeader
        title="Transfer record"
        description={`${transfer.asset.assetTag} · ${transfer.asset.name}`}
        backHref={canReadAll ? '/transfers' : '/my-assets'}
        backLabel={canReadAll ? 'Back to transfers' : 'Back to my assets'}
        justCreated={false}
      />
      <Card title="Record">
        <TransferRecord transfer={transfer} />
      </Card>
      <TransferActions
        transferId={transfer.id}
        status={transfer.status}
        // The server refuses the receiver deciding on their own transfer (SOD-2).
        canApprove={!isReceiver && hasAnyPermission(user.permissions, ['transfers.approve'])}
        canAcknowledge={
          isReceiver && hasAnyPermission(user.permissions, ['assignments.acknowledge'])
        }
        canCancel={hasAnyPermission(user.permissions, ['transfers.manage'])}
      />
    </>
  );
}
