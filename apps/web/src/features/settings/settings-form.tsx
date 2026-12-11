'use client';

import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { Alert, Button, Checkbox, Field, Form, FormActions, Input, Select } from '@/design-system';
import { describeError } from '@/lib/api-error';
import type { OrganizationSettings } from '@/lib/api-types';
import { apiRequest } from '@/lib/client-api';
import { formatReminderDays, parseReminderDays } from './reminder-days';

/** The runtime's lists, plus the current value so a stored choice is never silently dropped. */
function withCurrent(values: readonly string[], current: string): string[] {
  return values.includes(current) ? [...values] : [current, ...values];
}

function currencies(current: string): string[] {
  return withCurrent(Intl.supportedValuesOf('currency'), current);
}

function timeZones(current: string): string[] {
  // Browsers leave UTC out of their list and may name a zone differently from the stored one.
  return withCurrent(withCurrent(Intl.supportedValuesOf('timeZone'), 'UTC'), current);
}

export function SettingsForm({ settings }: { readonly settings: OrganizationSettings }): ReactNode {
  const router = useRouter();
  const [name, setName] = useState(settings.name);
  const [currency, setCurrency] = useState(settings.currency);
  const [timeZone, setTimeZone] = useState(settings.timeZone);
  const [prefix, setPrefix] = useState(settings.assetTagPrefix);
  const [approval, setApproval] = useState(settings.allocationApprovalEnabled);
  const [reminderText, setReminderText] = useState(
    formatReminderDays(settings.warrantyReminderDays),
  );
  const [reminderError, setReminderError] = useState<string>();
  const [outcome, setOutcome] = useState<{ tone: 'success' | 'danger'; text: string }>();
  const [isBusy, setIsBusy] = useState(false);
  const currencyOptions = useMemo(() => currencies(settings.currency), [settings.currency]);
  const zoneOptions = useMemo(() => timeZones(settings.timeZone), [settings.timeZone]);

  async function onSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (isBusy) return;
    setOutcome(undefined);
    const reminders = parseReminderDays(reminderText);
    if (!reminders.ok) {
      setReminderError(reminders.error);
      return;
    }
    setReminderError(undefined);
    setIsBusy(true);
    try {
      await apiRequest('PATCH', '/settings', {
        name: name.trim(),
        currency,
        timeZone,
        assetTagPrefix: prefix.trim().toUpperCase(),
        allocationApprovalEnabled: approval,
        warrantyReminderDays: reminders.days,
        expectedUpdatedAt: settings.updatedAt,
      });
      setOutcome({ tone: 'success', text: 'Settings saved.' });
      router.refresh();
    } catch (caught: unknown) {
      setOutcome({ tone: 'danger', text: describeError(caught) });
    } finally {
      setIsBusy(false);
    }
  }

  return (
    <Form onSubmit={(event) => void onSubmit(event)} aria-label="Edit organization settings">
      {outcome === undefined ? null : <Alert tone={outcome.tone}>{outcome.text}</Alert>}
      <Field label="Organization name">
        {(control) => (
          <Input
            {...control}
            required
            maxLength={200}
            value={name}
            onChange={(event) => setName(event.currentTarget.value)}
          />
        )}
      </Field>
      <Field label="Currency" hint="Used to show purchase costs.">
        {(control) => (
          <Select
            {...control}
            value={currency}
            onChange={(event) => setCurrency(event.currentTarget.value)}
          >
            {currencyOptions.map((code) => (
              <option key={code} value={code}>
                {code}
              </option>
            ))}
          </Select>
        )}
      </Field>
      <Field label="Time zone" hint="Used to show dates and times.">
        {(control) => (
          <Select
            {...control}
            value={timeZone}
            onChange={(event) => setTimeZone(event.currentTarget.value)}
          >
            {zoneOptions.map((zone) => (
              <option key={zone} value={zone}>
                {zone}
              </option>
            ))}
          </Select>
        )}
      </Field>
      <Field
        label="Asset tag prefix"
        hint="1 to 10 capital letters or digits, for example AST. Applies to new assets only."
      >
        {(control) => (
          <Input
            {...control}
            required
            maxLength={10}
            autoCapitalize="characters"
            value={prefix}
            onChange={(event) => setPrefix(event.currentTarget.value.toUpperCase())}
          />
        )}
      </Field>
      <Checkbox
        label="Require approval for allocations"
        description="A Department Manager approves each allocation to their department."
        checked={approval}
        onChange={(event) => setApproval(event.currentTarget.checked)}
      />
      <Field
        label="Warranty reminder days"
        hint="Days before warranty expiry to send reminders, for example 90, 60, 30, 0."
        error={reminderError}
      >
        {(control) => (
          <Input
            {...control}
            inputMode="numeric"
            value={reminderText}
            onChange={(event) => setReminderText(event.currentTarget.value)}
          />
        )}
      </Field>
      <FormActions>
        <Button type="submit" isBusy={isBusy}>
          Save settings
        </Button>
      </FormActions>
    </Form>
  );
}
