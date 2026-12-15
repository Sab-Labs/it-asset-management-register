import type { ReactNode } from 'react';
import { Badge, Card, DataTable, Stack, Text } from '@/design-system';
import type { AssetLifecycle } from '@/lib/api-types';
import { formatDateTime } from '@/lib/query';
import { LIFECYCLE_STAGE_LABELS } from './retirement-format';

/** RTR-4: the REQ Module 11 stages, when each was first reached, and where the asset is now. */
export function LifecycleCard({ lifecycle }: { readonly lifecycle: AssetLifecycle }): ReactNode {
  return (
    <Card title="Lifecycle" description="The lifecycle stages this asset has reached.">
      <Stack>
        {lifecycle.currentStage === null ? (
          <Text muted>The asset is lost, so it is outside the lifecycle for now.</Text>
        ) : null}
        <DataTable
          caption="Lifecycle stages"
          rows={lifecycle.stages}
          rowKey={(entry) => entry.stage}
          columns={[
            { header: 'Stage', cell: (entry) => LIFECYCLE_STAGE_LABELS[entry.stage] },
            {
              header: 'First reached',
              cell: (entry) =>
                entry.reachedAt === null ? 'Not reached' : formatDateTime(entry.reachedAt),
              muted: true,
            },
            {
              header: 'Now',
              cell: (entry) =>
                entry.stage === lifecycle.currentStage ? <Badge tone="info">Current</Badge> : '',
            },
          ]}
        />
      </Stack>
    </Card>
  );
}
