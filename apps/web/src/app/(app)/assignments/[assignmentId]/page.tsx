import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { Card, Inline } from '@/design-system';
import { AssignmentActions } from '@/features/assignments/assignment-actions';
import { AssignmentRecord } from '@/features/assignments/assignment-record';
import { PrintButton } from '@/features/assignments/print-button';
import { RecordHeader } from '@/features/master-data/record-header';
import { AccessDenied } from '@/features/shared/access-denied';
import type { Assignment } from '@/lib/api-types';
import { hasAnyPermission } from '@/lib/navigation';
import { pageData } from '@/lib/page-data';
import { serverGet } from '@/lib/server-api';
import { requireCurrentUser } from '@/lib/session';

export const metadata: Metadata = { title: 'Allocation · IT Asset Management Register' };

export default async function AssignmentPage({
  params,
}: {
  readonly params: Promise<{ readonly assignmentId: string }>;
}): Promise<ReactNode> {
  const { assignmentId } = await params;
  const user = await requireCurrentUser();
  // Outside the caller's scope comes back as 404, like a missing record.
  const assignment = pageData(
    await serverGet<Assignment>(`/assignments/${encodeURIComponent(assignmentId)}`),
  );
  if (assignment === null) return <AccessDenied />;
  const canReadAll = hasAnyPermission(user.permissions, [
    'assignments.read',
    'assignments.read.department',
  ]);

  return (
    <>
      <RecordHeader
        title="Allocation record"
        description={`${assignment.asset.assetTag} to ${assignment.employee.fullName}`}
        backHref={canReadAll ? '/assignments' : '/my-assets'}
        backLabel={canReadAll ? 'Back to assignments' : 'Back to my assets'}
        justCreated={false}
      />
      <Card title="Record">
        <AssignmentRecord assignment={assignment} />
      </Card>
      <Inline>
        <AssignmentActions
          assignmentId={assignment.id}
          status={assignment.status}
          canApprove={hasAnyPermission(user.permissions, ['assignments.approve'])}
          canAcknowledge={
            hasAnyPermission(user.permissions, ['assignments.acknowledge']) &&
            user.employee?.id === assignment.employee.id
          }
          canCancel={hasAnyPermission(user.permissions, ['assignments.manage'])}
        />
        <PrintButton />
      </Inline>
    </>
  );
}
