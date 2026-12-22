import type { ReactNode } from 'react';
import { Alert, ButtonLink, PageHeader } from '@/design-system';

export interface RecordHeaderProps {
  readonly title: string;
  readonly description: string;
  readonly backHref: string;
  readonly backLabel: string;
  readonly justCreated: boolean;
}

export function RecordHeader({
  title,
  description,
  backHref,
  backLabel,
  justCreated,
}: RecordHeaderProps): ReactNode {
  return (
    <>
      <PageHeader
        title={title}
        description={description}
        actions={
          <ButtonLink href={backHref} icon="arrowLeft">
            {backLabel}
          </ButtonLink>
        }
      />
      {justCreated ? <Alert tone="success">Created.</Alert> : null}
    </>
  );
}
