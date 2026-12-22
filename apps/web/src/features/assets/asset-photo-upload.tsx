'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { Alert, Button, Field, Form, FormActions, Input } from '@/design-system';
import { describeError } from '@/lib/api-error';
import type { AssetDocument } from '@/lib/api-types';
import { apiRequest } from '@/lib/client-api';

// The API's rules (DOC-1); checked here only to save a pointless upload.
const MAX_PHOTO_BYTES = 5 * 1024 * 1024;
const PHOTO_TYPES = ['image/png', 'image/jpeg'];

function problemWith(file: File | undefined): string | undefined {
  if (file === undefined) return 'Choose a photo to upload.';
  if (!PHOTO_TYPES.includes(file.type)) return 'A photo must be a PNG or JPEG file.';
  if (file.size > MAX_PHOTO_BYTES) return 'A photo may be at most 5 MB.';
  return undefined;
}

/** Adds an image document; the newest clean one is the asset's photo (DOC-7). */
export function AssetPhotoUpload({ assetId }: { readonly assetId: string }): ReactNode {
  const router = useRouter();
  const [file, setFile] = useState<File>();
  const [fileError, setFileError] = useState<string>();
  const [outcome, setOutcome] = useState<{ tone: 'success' | 'danger'; text: string }>();
  const [isBusy, setIsBusy] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (isBusy) return;
    setOutcome(undefined);
    const problem = problemWith(file);
    setFileError(problem);
    if (file === undefined || problem !== undefined) return;
    const form = new FormData();
    form.append('kind', 'image');
    form.append('file', file);
    setIsBusy(true);
    try {
      const saved = await apiRequest<AssetDocument>(
        'POST',
        `/assets/${encodeURIComponent(assetId)}/documents`,
        form,
      );
      setOutcome({
        tone: 'success',
        text:
          saved.scanStatus === 'clean'
            ? 'Photo uploaded.'
            : 'Uploaded. The photo appears here once it passes a malware scan.',
      });
      router.refresh();
    } catch (caught: unknown) {
      setOutcome({ tone: 'danger', text: describeError(caught) });
    } finally {
      setIsBusy(false);
    }
  }

  return (
    <Form onSubmit={(event) => void onSubmit(event)} aria-label="Asset photo">
      {outcome === undefined ? null : <Alert tone={outcome.tone}>{outcome.text}</Alert>}
      <Field label="Upload a photo" hint="PNG or JPEG, up to 5 MB." error={fileError}>
        {(control) => (
          <Input
            {...control}
            type="file"
            name="photo"
            accept=".png,.jpg,.jpeg,image/png,image/jpeg"
            onChange={(event) => {
              setFile(event.target.files?.[0]);
              setFileError(undefined);
            }}
          />
        )}
      </Field>
      <FormActions>
        <Button type="submit" isBusy={isBusy}>
          Upload photo
        </Button>
      </FormActions>
    </Form>
  );
}
