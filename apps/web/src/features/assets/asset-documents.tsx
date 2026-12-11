'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { ChangeEvent, FormEvent, ReactNode } from 'react';
import {
  Alert,
  Badge,
  Button,
  ConfirmDialog,
  DataTable,
  DownloadLink,
  EmptyState,
  Field,
  Form,
  FormActions,
  Inline,
  Input,
  Select,
  Stack,
} from '@/design-system';
import { describeError } from '@/lib/api-error';
import type { AssetDocument } from '@/lib/api-types';
import { apiRequest } from '@/lib/client-api';
import { formatDateTime } from '@/lib/query';

export interface AssetDocumentsProps {
  readonly assetId: string;
  readonly documents: readonly AssetDocument[];
  readonly canManage: boolean;
}

// The API's limits (DOC-1); checked here only to save a pointless upload.
const MAX_FILE_BYTES = 10 * 1024 * 1024;
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const ACCEPT = '.pdf,.png,.jpg,.jpeg,application/pdf,image/png,image/jpeg';

const KIND_LABELS: Readonly<Record<AssetDocument['kind'], string>> = {
  invoice: 'Invoice',
  document: 'Document',
  image: 'Image',
};

export function formatSize(bytes: number): string {
  if (bytes < 1024) return `${String(bytes)} bytes`;
  if (bytes < 1024 * 1024) return `${String(Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function AssetDocuments({ assetId, documents, canManage }: AssetDocumentsProps): ReactNode {
  const base = `/assets/${encodeURIComponent(assetId)}/documents`;
  return (
    <Stack>
      {canManage ? <UploadForm path={base} /> : null}
      {documents.length === 0 ? (
        <EmptyState
          title="No documents"
          description="Invoices, documents and images appear here."
        />
      ) : (
        <DataTable
          caption="Documents"
          rows={documents}
          rowKey={(document) => document.id}
          columns={[
            { header: 'Name', cell: (document) => document.name },
            { header: 'Kind', cell: (document) => KIND_LABELS[document.kind] },
            { header: 'Size', cell: (document) => formatSize(document.sizeBytes), muted: true },
            {
              header: 'Status',
              cell: (document) =>
                document.scanStatus === 'clean' ? (
                  <Badge tone="success">Ready</Badge>
                ) : (
                  <Badge tone="warning">Awaiting scan</Badge>
                ),
            },
            {
              header: 'Uploaded',
              cell: (document) => formatDateTime(document.uploadedAt),
              muted: true,
            },
            {
              header: 'Actions',
              cell: (document) => (
                <Inline>
                  {document.scanStatus === 'clean' ? (
                    <DownloadLink
                      href={`/api/v1${base}/${document.id}/download`}
                      label={`Download ${document.name}`}
                    >
                      Download
                    </DownloadLink>
                  ) : null}
                  {canManage ? (
                    <RemoveButton path={`${base}/${document.id}`} name={document.name} />
                  ) : null}
                </Inline>
              ),
            },
          ]}
        />
      )}
    </Stack>
  );
}

function UploadForm({ path }: { readonly path: string }): ReactNode {
  const router = useRouter();
  const [file, setFile] = useState<File>();
  const [kind, setKind] = useState<AssetDocument['kind']>('invoice');
  const [fileError, setFileError] = useState<string>();
  const [outcome, setOutcome] = useState<{ tone: 'success' | 'danger'; text: string }>();
  const [isBusy, setIsBusy] = useState(false);

  function onFileChange(event: ChangeEvent<HTMLInputElement>): void {
    setFile(event.target.files?.[0]);
    setFileError(undefined);
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (isBusy) return;
    setOutcome(undefined);
    if (file === undefined) {
      setFileError('Choose a file to upload.');
      return;
    }
    const limit = file.type.startsWith('image/') ? MAX_IMAGE_BYTES : MAX_FILE_BYTES;
    if (file.size > limit) {
      setFileError('Files may be at most 10 MB, and images at most 5 MB.');
      return;
    }
    setFileError(undefined);
    const form = new FormData();
    form.append('kind', kind);
    form.append('file', file);
    setIsBusy(true);
    try {
      await apiRequest('POST', path, form);
      setOutcome({
        tone: 'success',
        text: 'Uploaded. It can be downloaded once it has been scanned for malware.',
      });
      router.refresh();
    } catch (caught: unknown) {
      setOutcome({ tone: 'danger', text: describeError(caught) });
    } finally {
      setIsBusy(false);
    }
  }

  return (
    <Form onSubmit={(event) => void onSubmit(event)} aria-label="Upload a document">
      {outcome === undefined ? null : <Alert tone={outcome.tone}>{outcome.text}</Alert>}
      <Field label="File" hint="PDF up to 10 MB; PNG or JPEG up to 5 MB." error={fileError}>
        {(control) => (
          <Input {...control} type="file" name="file" accept={ACCEPT} onChange={onFileChange} />
        )}
      </Field>
      <Field label="Kind">
        {(control) => (
          <Select
            {...control}
            name="kind"
            value={kind}
            onChange={(event) => {
              const value = event.target.value;
              if (value === 'invoice' || value === 'document' || value === 'image') setKind(value);
            }}
          >
            {Object.entries(KIND_LABELS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </Select>
        )}
      </Field>
      <FormActions>
        <Button type="submit" isBusy={isBusy}>
          Upload
        </Button>
      </FormActions>
    </Form>
  );
}

function RemoveButton({ path, name }: { readonly path: string; readonly name: string }): ReactNode {
  const router = useRouter();
  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState<string>();

  async function remove(): Promise<void> {
    setIsBusy(true);
    setError(undefined);
    try {
      await apiRequest('DELETE', path);
      router.refresh();
    } catch (caught: unknown) {
      setError(describeError(caught));
    } finally {
      setIsBusy(false);
    }
  }

  return (
    <>
      <ConfirmDialog
        triggerLabel="Remove"
        title="Remove this document?"
        description={`"${name}" will no longer be listed. Its record is kept for the audit trail.`}
        confirmLabel="Remove document"
        isBusy={isBusy}
        onConfirm={() => void remove()}
      />
      {error === undefined ? null : <Alert tone="danger">{error}</Alert>}
    </>
  );
}
