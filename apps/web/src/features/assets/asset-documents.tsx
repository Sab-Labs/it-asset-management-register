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
  ImageGallery,
  Inline,
  Input,
  Select,
  Stack,
  Text,
} from '@/design-system';
import { describeError } from '@/lib/api-error';
import type { AssetDocument } from '@/lib/api-types';
import { apiRequest } from '@/lib/client-api';
import { formatDateTime } from '@/lib/query';

export interface AssetDocumentsProps {
  readonly assetId: string;
  readonly documents: readonly AssetDocument[];
  readonly canManage: boolean;
  /** A maintenance ticket's documents live under the ticket (MNT-6). */
  readonly basePath?: string;
  /** Defaults to canManage. */
  readonly canUpload?: boolean;
  readonly uploadKinds?: readonly DocumentKind[];
}

type DocumentKind = AssetDocument['kind'];
const ASSET_KINDS: readonly DocumentKind[] = ['invoice', 'document', 'image'];

// The API's limits (DOC-1); checked here only to save a pointless upload.
const MAX_FILE_BYTES = 10 * 1024 * 1024;
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const ACCEPT = '.pdf,.png,.jpg,.jpeg,application/pdf,image/png,image/jpeg';

const KIND_LABELS: Readonly<Record<AssetDocument['kind'], string>> = {
  invoice: 'Invoice',
  document: 'Document',
  image: 'Image',
  service_report: 'Service report',
};

export function formatSize(bytes: number): string {
  if (bytes < 1024) return `${String(bytes)} bytes`;
  if (bytes < 1024 * 1024) return `${String(Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** Only clean files can be downloaded; an infected one's bytes are already deleted (H-02). */
const SCAN_BADGES: Record<AssetDocument['scanStatus'], ReactNode> = {
  clean: <Badge tone="success">Ready</Badge>,
  quarantined: <Badge tone="warning">Awaiting scan</Badge>,
  infected: <Badge tone="danger">Malware found</Badge>,
};

export function AssetDocuments({
  assetId,
  documents,
  canManage,
  basePath,
  canUpload = canManage,
  uploadKinds = ASSET_KINDS,
}: AssetDocumentsProps): ReactNode {
  const base = basePath ?? `/assets/${encodeURIComponent(assetId)}/documents`;
  return (
    <Stack>
      {canUpload ? <UploadForm path={base} kinds={uploadKinds} /> : null}
      {/* Only the asset's own images have a view address; a ticket's documents do not (DOC-6). */}
      {basePath === undefined ? <AssetImages base={base} documents={documents} /> : null}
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
              cell: (document) => SCAN_BADGES[document.scanStatus],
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

/** Clean images as pictures; an unscanned image is only counted, never shown (DOC-3). */
function AssetImages({
  base,
  documents,
}: {
  readonly base: string;
  readonly documents: readonly AssetDocument[];
}): ReactNode {
  const images = documents.filter((document) => document.kind === 'image');
  const clean = images.filter((document) => document.scanStatus === 'clean');
  const waiting = images.filter((document) => document.scanStatus === 'quarantined').length;
  if (clean.length === 0 && waiting === 0) return null;
  return (
    <Stack>
      <ImageGallery
        label="Asset images"
        images={clean.map((document) => ({
          key: document.id,
          src: `/api/v1${base}/${document.id}/view`,
          alt: document.name,
          caption: document.name,
        }))}
      />
      {waiting === 0 ? null : (
        <Text muted>
          {waiting === 1
            ? '1 image is waiting for its malware scan.'
            : `${String(waiting)} images are waiting for their malware scan.`}
        </Text>
      )}
    </Stack>
  );
}

function UploadForm({
  path,
  kinds,
}: {
  readonly path: string;
  readonly kinds: readonly DocumentKind[];
}): ReactNode {
  const router = useRouter();
  const [file, setFile] = useState<File>();
  const [kind, setKind] = useState<DocumentKind>(kinds[0] ?? 'invoice');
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
              const match = kinds.find((candidate) => candidate === event.target.value);
              if (match !== undefined) setKind(match);
            }}
          >
            {kinds.map((value) => (
              <option key={value} value={value}>
                {KIND_LABELS[value]}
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
