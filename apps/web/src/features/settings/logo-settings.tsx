'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { ChangeEvent, FormEvent, ReactNode } from 'react';
import {
  Alert,
  BrandMark,
  Button,
  ConfirmDialog,
  Field,
  Form,
  FormActions,
  Inline,
  Input,
  Stack,
  Text,
} from '@/design-system';
import { ApiError, describeError } from '@/lib/api-error';
import type { OrganizationLogo } from '@/lib/api-types';
import { apiRequest } from '@/lib/client-api';

/** The API's limit (BRAND-1); checked here first so a large file is not sent for nothing. */
export const MAX_LOGO_BYTES = 512 * 1024;
const ACCEPTED_TYPES = ['image/png', 'image/jpeg'];
const ACCEPT = '.png,.jpg,.jpeg,image/png,image/jpeg';
const PATH = '/settings/logo';

// The shared messages describe asset documents; these say what applies to a logo.
const LOGO_MESSAGES: Readonly<Record<string, string>> = {
  UNSUPPORTED_FILE:
    'The logo must be a PNG or JPEG file of at most 512 KB, 16 to 2048 pixels on each side.',
  PAYLOAD_TOO_LARGE: 'The logo may be at most 512 KB.',
  SCAN_UNAVAILABLE: 'The malware scan is unavailable, so the logo was not saved. Try again later.',
};

function describeLogoError(error: unknown): string {
  return (
    (error instanceof ApiError ? LOGO_MESSAGES[error.code] : undefined) ?? describeError(error)
  );
}

type Outcome = { readonly tone: 'success' | 'danger'; readonly text: string };

/** Lets a Super Admin upload, replace or remove the logo shown in the sidebar and at sign-in. */
export function LogoSettings({ logo }: { readonly logo: OrganizationLogo | null }): ReactNode {
  const router = useRouter();
  const [file, setFile] = useState<File>();
  const [fileError, setFileError] = useState<string>();
  const [outcome, setOutcome] = useState<Outcome>();
  const [isBusy, setIsBusy] = useState(false);

  function onFileChange(event: ChangeEvent<HTMLInputElement>): void {
    setFile(event.target.files?.[0]);
    setFileError(undefined);
  }

  async function run(work: () => Promise<void>, success: string): Promise<void> {
    setIsBusy(true);
    setOutcome(undefined);
    try {
      await work();
      setOutcome({ tone: 'success', text: success });
      router.refresh();
    } catch (caught: unknown) {
      setOutcome({ tone: 'danger', text: describeLogoError(caught) });
    } finally {
      setIsBusy(false);
    }
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (isBusy) return;
    setOutcome(undefined);
    if (file === undefined) {
      setFileError('Choose a PNG or JPEG file.');
      return;
    }
    // The browser's type is only a hint; the API checks the bytes themselves.
    if (!ACCEPTED_TYPES.includes(file.type)) {
      setFileError('The logo must be a PNG or JPEG file.');
      return;
    }
    if (file.size > MAX_LOGO_BYTES) {
      setFileError('The logo may be at most 512 KB.');
      return;
    }
    const form = new FormData();
    form.append('file', file);
    await run(
      () => apiRequest('PUT', PATH, form),
      'Logo saved. It now appears in the sidebar and on the sign-in page.',
    );
  }

  return (
    <Stack>
      <Inline>
        <BrandMark size="lg" logoUrl={logo?.url} />
        <Text muted>
          {logo === null
            ? 'No logo is set, so the default mark is shown.'
            : `Current logo: ${logo.contentType === 'image/png' ? 'PNG' : 'JPEG'}, ${String(Math.ceil(logo.sizeBytes / 1024))} KB.`}
        </Text>
      </Inline>
      {outcome === undefined ? null : <Alert tone={outcome.tone}>{outcome.text}</Alert>}
      <Form onSubmit={(event) => void onSubmit(event)} aria-label="Upload a logo">
        <Field
          label="Logo file"
          hint="PNG or JPEG, up to 512 KB, 16 to 2048 pixels on each side."
          error={fileError}
        >
          {(control) => (
            <Input {...control} type="file" name="file" accept={ACCEPT} onChange={onFileChange} />
          )}
        </Field>
        <FormActions>
          <Button type="submit" isBusy={isBusy}>
            {logo === null ? 'Upload logo' : 'Replace logo'}
          </Button>
        </FormActions>
      </Form>
      {logo === null ? null : (
        <ConfirmDialog
          triggerLabel="Remove logo"
          title="Remove the logo?"
          description="The default mark will be shown in the sidebar and on the sign-in page."
          confirmLabel="Remove logo"
          isBusy={isBusy}
          onConfirm={() => void run(() => apiRequest('DELETE', PATH), 'Logo removed.')}
        />
      )}
    </Stack>
  );
}
