import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { Badge, Card, DetailList, PageHeader, Stack, Text, TextLink } from '@/design-system';
import { actorLabel, metadataEntries, targetLabel } from '@/features/audit-log/audit-log-format';
import { AccessDenied } from '@/features/shared/access-denied';
import type { AuditLogEntry } from '@/lib/api-types';
import { pageData } from '@/lib/page-data';
import { formatDateTime } from '@/lib/query';
import { serverGet } from '@/lib/server-api';

export const metadata: Metadata = { title: 'Audit log entry · IT Asset Management Register' };

export default async function AuditLogEntryPage({
  params,
}: {
  readonly params: Promise<{ auditLogId: string }>;
}): Promise<ReactNode> {
  const { auditLogId } = await params;
  // Unknown or malformed ids are not found (404/400 from the API).
  const entry = pageData(
    await serverGet<AuditLogEntry>(`/audit-logs/${encodeURIComponent(auditLogId)}`),
  );
  if (entry === null) return <AccessDenied />;
  const details = metadataEntries(entry.metadata);

  return (
    <>
      <PageHeader
        title={entry.action}
        description={formatDateTime(entry.createdAt)}
        actions={<TextLink href="/audit-log">Back to the audit log</TextLink>}
      />
      <Stack>
        <Card title="Entry">
          <DetailList
            items={[
              { label: 'Time', value: formatDateTime(entry.createdAt) },
              { label: 'Actor', value: actorLabel(entry.actor) },
              { label: 'Action', value: entry.action },
              { label: 'Target', value: targetLabel(entry.entityType, entry.entityId) },
              {
                label: 'Outcome',
                value: (
                  <Badge tone={entry.outcome === 'success' ? 'success' : 'danger'}>
                    {entry.outcome === 'success' ? 'Success' : 'Failure'}
                  </Badge>
                ),
              },
              { label: 'IP address', value: entry.ipAddress ?? '—' },
              { label: 'Trace id', value: entry.traceId ?? '—' },
            ]}
          />
        </Card>
        <Card title="Details">
          {details.length === 0 ? (
            <Text muted>No details were recorded.</Text>
          ) : (
            <DetailList items={details.map(([label, value]) => ({ label, value }))} />
          )}
        </Card>
      </Stack>
    </>
  );
}
