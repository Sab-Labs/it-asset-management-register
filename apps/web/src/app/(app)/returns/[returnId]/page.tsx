import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { Card, Inline } from '@/design-system';
import { PrintButton } from '@/features/assignments/print-button';
import { RecordHeader } from '@/features/master-data/record-header';
import { AcknowledgeReturnButton } from '@/features/returns/acknowledge-return-button';
import { InspectForm } from '@/features/returns/inspect-form';
import { ReturnRecord } from '@/features/returns/return-record';
import { AccessDenied } from '@/features/shared/access-denied';
import type { AssetReturn } from '@/lib/api-types';
import { hasAnyPermission } from '@/lib/navigation';
import { pageData } from '@/lib/page-data';
import { serverGet } from '@/lib/server-api';
import { requireCurrentUser } from '@/lib/session';

export const metadata: Metadata = { title: 'Return · IT Asset Management Register' };

export default async function ReturnPage({
  params,
}: {
  readonly params: Promise<{ readonly returnId: string }>;
}): Promise<ReactNode> {
  const { returnId } = await params;
  const user = await requireCurrentUser();
  // Outside the caller's scope comes back as 404, like a missing record.
  const record = pageData(await serverGet<AssetReturn>(`/returns/${encodeURIComponent(returnId)}`));
  if (record === null) return <AccessDenied />;
  const isReturner = user.employee?.id === record.employee.id;
  const canReadAll = hasAnyPermission(user.permissions, [
    'assignments.read',
    'assignments.read.department',
  ]);
  // The server refuses the returner inspecting their own asset (RET-4); the form is not offered.
  const canInspect =
    record.status === 'pending_inspection' &&
    !isReturner &&
    hasAnyPermission(user.permissions, ['returns.manage']);
  const canAcknowledge =
    isReturner &&
    record.acknowledgedAt === null &&
    hasAnyPermission(user.permissions, ['returns.acknowledge']);

  return (
    <>
      <RecordHeader
        title="Return record"
        description={`${record.asset.assetTag} from ${record.employee.fullName}`}
        backHref={canReadAll ? '/returns' : '/my-assets'}
        backLabel={canReadAll ? 'Back to returns' : 'Back to my assets'}
        justCreated={false}
      />
      <Card title="Record">
        <ReturnRecord record={record} />
      </Card>
      {canInspect ? (
        <Card title="Inspection" description="Decide whether the asset is available again.">
          <InspectForm returnId={record.id} />
        </Card>
      ) : null}
      <Inline>
        {canAcknowledge ? <AcknowledgeReturnButton returnId={record.id} /> : null}
        <PrintButton />
      </Inline>
    </>
  );
}
