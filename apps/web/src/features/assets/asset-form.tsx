'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import {
  Alert,
  Button,
  Checkbox,
  Field,
  Fieldset,
  Form,
  FormActions,
  Input,
  Select,
  Textarea,
} from '@/design-system';
import type { SelectOption } from '@/features/master-data/form-spec';
import { describeError } from '@/lib/api-error';
import type { Asset, AssetCategory, AssetCondition, CustomFieldDefinition } from '@/lib/api-types';
import { apiRequest } from '@/lib/client-api';
import { CONDITION_LABELS } from './asset-format';

// Limits mirror the API's DTOs; the API remains the control.
const COST_PATTERN = /^\d{1,12}(\.\d{1,2})?$/;
const COST_ERROR = 'Enter an amount such as 1250.00, with at most 2 decimals.';

type TextKey =
  | 'name'
  | 'manufacturer'
  | 'model'
  | 'serialNumber'
  | 'description'
  | 'purchaseDate'
  | 'purchaseCost'
  | 'vendor'
  | 'invoiceNumber'
  | 'warrantyStartDate'
  | 'warrantyEndDate'
  | 'warrantyProvider'
  | 'warrantyReference'
  | 'amcDetails'
  | 'locationId'
  | 'departmentId'
  | 'remarks';

interface TextSpec {
  readonly key: TextKey;
  readonly label: string;
  readonly kind: 'text' | 'textarea' | 'date' | 'money' | 'location' | 'department';
  readonly maxLength?: number;
  readonly hint?: string;
}

const FIELDS: readonly TextSpec[] = [
  { key: 'manufacturer', label: 'Manufacturer', kind: 'text', maxLength: 100 },
  { key: 'model', label: 'Model', kind: 'text', maxLength: 100 },
  {
    key: 'serialNumber',
    label: 'Serial number',
    kind: 'text',
    maxLength: 100,
    hint: 'Must be unique when given.',
  },
  { key: 'description', label: 'Description', kind: 'textarea', maxLength: 2000 },
  { key: 'purchaseDate', label: 'Purchase date', kind: 'date' },
  { key: 'purchaseCost', label: 'Purchase cost', kind: 'money', hint: 'For example 1250.00.' },
  { key: 'vendor', label: 'Vendor', kind: 'text', maxLength: 200 },
  { key: 'invoiceNumber', label: 'Invoice number', kind: 'text', maxLength: 100 },
  { key: 'warrantyStartDate', label: 'Warranty start date', kind: 'date' },
  { key: 'warrantyEndDate', label: 'Warranty end date', kind: 'date' },
  { key: 'warrantyProvider', label: 'Warranty provider', kind: 'text', maxLength: 200 },
  { key: 'warrantyReference', label: 'Warranty reference', kind: 'text', maxLength: 100 },
  { key: 'amcDetails', label: 'AMC details', kind: 'textarea', maxLength: 2000 },
  { key: 'locationId', label: 'Location', kind: 'location' },
  { key: 'departmentId', label: 'Department', kind: 'department' },
  { key: 'remarks', label: 'Remarks', kind: 'textarea', maxLength: 2000 },
];

const CONDITIONS: readonly AssetCondition[] = ['new', 'good', 'fair', 'damaged'];

function isCondition(value: string): value is AssetCondition {
  return CONDITIONS.some((condition) => condition === value);
}

type CustomState = Record<string, string | boolean>;

function initialText(asset: Asset | undefined): Record<TextKey, string> {
  return {
    name: asset?.name ?? '',
    manufacturer: asset?.manufacturer ?? '',
    model: asset?.model ?? '',
    serialNumber: asset?.serialNumber ?? '',
    description: asset?.description ?? '',
    purchaseDate: asset?.purchaseDate ?? '',
    purchaseCost: asset?.purchaseCost ?? '',
    vendor: asset?.vendor ?? '',
    invoiceNumber: asset?.invoiceNumber ?? '',
    warrantyStartDate: asset?.warrantyStartDate ?? '',
    warrantyEndDate: asset?.warrantyEndDate ?? '',
    warrantyProvider: asset?.warrantyProvider ?? '',
    warrantyReference: asset?.warrantyReference ?? '',
    amcDetails: asset?.amcDetails ?? '',
    locationId: asset?.location?.id ?? '',
    departmentId: asset?.department?.id ?? '',
    remarks: asset?.remarks ?? '',
  };
}

function initialCustom(asset: Asset | undefined): CustomState {
  const state: CustomState = {};
  for (const [key, value] of Object.entries(asset?.customValues ?? {})) {
    state[key] = typeof value === 'boolean' ? value : String(value);
  }
  return state;
}

/** Typed values for the category's fields; empty optional fields are left out. */
function customValuesFor(
  definitions: readonly CustomFieldDefinition[],
  state: CustomState,
): Record<string, string | number | boolean> {
  const values: Record<string, string | number | boolean> = {};
  for (const definition of definitions) {
    const raw = state[definition.key];
    if (definition.type === 'boolean') {
      values[definition.key] = raw === true;
      continue;
    }
    const text = typeof raw === 'string' ? raw.trim() : '';
    if (text === '') continue;
    values[definition.key] = definition.type === 'number' ? Number(text) : text;
  }
  return values;
}

function orNull(value: string): string | null {
  const trimmed = value.trim();
  return trimmed === '' ? null : trimmed;
}

export interface AssetFormProps {
  readonly categories: readonly AssetCategory[];
  readonly locations: readonly SelectOption[];
  readonly departments: readonly SelectOption[];
  /** Present when editing; absent when registering a new asset. */
  readonly asset?: Asset;
}

export function AssetForm({
  categories,
  locations,
  departments,
  asset,
}: AssetFormProps): ReactNode {
  const router = useRouter();
  const isEdit = asset !== undefined;
  const [text, setText] = useState(() => initialText(asset));
  const [categoryId, setCategoryId] = useState(asset?.category.id ?? categories[0]?.id ?? '');
  const [condition, setCondition] = useState<AssetCondition>(asset?.condition ?? 'new');
  const [custom, setCustom] = useState<CustomState>(() => initialCustom(asset));
  const [costError, setCostError] = useState<string>();
  const [outcome, setOutcome] = useState<{ tone: 'success' | 'danger'; text: string }>();
  const [isBusy, setIsBusy] = useState(false);
  const definitions =
    categories.find((category) => category.id === categoryId)?.customFieldDefinitions ?? [];

  function setField(key: TextKey, value: string): void {
    setText((current) => ({ ...current, [key]: value }));
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (isBusy) return;
    setOutcome(undefined);
    const cost = orNull(text.purchaseCost);
    if (cost !== null && !COST_PATTERN.test(cost)) {
      setCostError(COST_ERROR);
      return;
    }
    setCostError(undefined);
    const fields = {
      name: text.name.trim(),
      manufacturer: orNull(text.manufacturer),
      model: orNull(text.model),
      serialNumber: orNull(text.serialNumber),
      description: orNull(text.description),
      purchaseDate: orNull(text.purchaseDate),
      purchaseCost: cost,
      vendor: orNull(text.vendor),
      invoiceNumber: orNull(text.invoiceNumber),
      warrantyStartDate: orNull(text.warrantyStartDate),
      warrantyEndDate: orNull(text.warrantyEndDate),
      warrantyProvider: orNull(text.warrantyProvider),
      warrantyReference: orNull(text.warrantyReference),
      amcDetails: orNull(text.amcDetails),
      locationId: orNull(text.locationId),
      departmentId: orNull(text.departmentId),
      condition,
      remarks: orNull(text.remarks),
      customValues: customValuesFor(definitions, custom),
    };
    setIsBusy(true);
    try {
      if (isEdit) {
        await apiRequest('PATCH', `/assets/${asset.id}`, {
          ...fields,
          expectedUpdatedAt: asset.updatedAt,
        });
        setOutcome({ tone: 'success', text: 'Asset saved.' });
        router.refresh();
      } else {
        const created = await apiRequest<Asset>('POST', '/assets', { ...fields, categoryId });
        router.push(`/assets/${created.id}`);
      }
    } catch (caught: unknown) {
      setOutcome({ tone: 'danger', text: describeError(caught) });
    } finally {
      setIsBusy(false);
    }
  }

  function renderField(spec: TextSpec): ReactNode {
    const value = text[spec.key];
    const onChange = (next: string): void => {
      setField(spec.key, next);
    };
    if (spec.kind === 'location' || spec.kind === 'department') {
      const options = spec.kind === 'location' ? locations : departments;
      return (
        <Field key={spec.key} label={spec.label}>
          {(control) => (
            <Select
              {...control}
              value={value}
              onChange={(event) => onChange(event.currentTarget.value)}
            >
              <option value="">None</option>
              {options.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </Select>
          )}
        </Field>
      );
    }
    return (
      <Field
        key={spec.key}
        label={spec.label}
        hint={spec.hint}
        error={spec.kind === 'money' ? costError : undefined}
      >
        {(control) =>
          spec.kind === 'textarea' ? (
            <Textarea
              {...control}
              maxLength={spec.maxLength}
              value={value}
              onChange={(event) => onChange(event.currentTarget.value)}
            />
          ) : (
            <Input
              {...control}
              type={spec.kind === 'date' ? 'date' : 'text'}
              inputMode={spec.kind === 'money' ? 'decimal' : undefined}
              maxLength={spec.maxLength}
              value={value}
              onChange={(event) => onChange(event.currentTarget.value)}
            />
          )
        }
      </Field>
    );
  }

  function renderCustomField(definition: CustomFieldDefinition): ReactNode {
    const value = custom[definition.key];
    if (definition.type === 'boolean') {
      return (
        <Checkbox
          key={definition.key}
          label={definition.label}
          checked={value === true}
          onChange={(event) => {
            const checked = event.currentTarget.checked;
            setCustom((current) => ({ ...current, [definition.key]: checked }));
          }}
        />
      );
    }
    return (
      <Field
        key={definition.key}
        label={definition.label}
        hint={definition.required ? 'Required.' : undefined}
      >
        {(control) => (
          <Input
            {...control}
            type={definition.type === 'text' ? 'text' : definition.type}
            maxLength={definition.type === 'text' ? 500 : undefined}
            required={definition.required}
            value={typeof value === 'string' ? value : ''}
            onChange={(event) => {
              const next = event.currentTarget.value;
              setCustom((current) => ({ ...current, [definition.key]: next }));
            }}
          />
        )}
      </Field>
    );
  }

  return (
    <Form
      onSubmit={(event) => void onSubmit(event)}
      aria-label={isEdit ? 'Edit asset' : 'Register asset'}
    >
      {outcome === undefined ? null : <Alert tone={outcome.tone}>{outcome.text}</Alert>}
      <Field label="Name">
        {(control) => (
          <Input
            {...control}
            required
            maxLength={200}
            value={text.name}
            onChange={(event) => setField('name', event.currentTarget.value)}
          />
        )}
      </Field>
      {isEdit ? null : (
        <Field label="Category" hint="Cannot change later: it is part of the asset tag.">
          {(control) => (
            <Select
              {...control}
              value={categoryId}
              onChange={(event) => setCategoryId(event.currentTarget.value)}
            >
              {categories.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name}
                </option>
              ))}
            </Select>
          )}
        </Field>
      )}
      <Field label="Condition">
        {(control) => (
          <Select
            {...control}
            value={condition}
            onChange={(event) => {
              const next = event.currentTarget.value;
              if (isCondition(next)) setCondition(next);
            }}
          >
            {CONDITIONS.map((code) => (
              <option key={code} value={code}>
                {CONDITION_LABELS[code]}
              </option>
            ))}
          </Select>
        )}
      </Field>
      {FIELDS.map((spec) => renderField(spec))}
      {definitions.length === 0 ? null : (
        <Fieldset legend="Category fields">
          {definitions.map((definition) => renderCustomField(definition))}
        </Fieldset>
      )}
      <FormActions>
        <Button type="submit" isBusy={isBusy}>
          {isEdit ? 'Save changes' : 'Register asset'}
        </Button>
      </FormActions>
    </Form>
  );
}
