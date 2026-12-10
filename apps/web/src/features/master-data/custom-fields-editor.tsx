'use client';

import type { ReactNode } from 'react';
import { Button, Checkbox, Field, Fieldset, Inline, Input, Select, Text } from '@/design-system';
import type { CustomFieldDefinition, CustomFieldType } from '@/lib/api-types';

export const MAX_CUSTOM_FIELDS = 20;

const TYPES: readonly { readonly value: CustomFieldType; readonly label: string }[] = [
  { value: 'text', label: 'Text' },
  { value: 'number', label: 'Number' },
  { value: 'date', label: 'Date' },
  { value: 'boolean', label: 'Yes / no' },
];

function isFieldType(value: string): value is CustomFieldType {
  return TYPES.some((type) => type.value === value);
}

/** Replaces one item of a list without mutating it. */
export function replaceAt<T>(items: readonly T[], index: number, item: T): readonly T[] {
  return items.map((current, position) => (position === index ? item : current));
}

/** The first key used twice, if any. The API refuses duplicates with DUPLICATE_FIELD_KEY. */
export function duplicateKey(fields: readonly CustomFieldDefinition[]): string | undefined {
  const seen = new Set<string>();
  for (const field of fields) {
    if (seen.has(field.key)) return field.key;
    seen.add(field.key);
  }
  return undefined;
}

export interface CustomFieldsEditorProps {
  readonly value: readonly CustomFieldDefinition[];
  readonly onChange: (fields: readonly CustomFieldDefinition[]) => void;
}

export function CustomFieldsEditor({ value, onChange }: CustomFieldsEditorProps): ReactNode {
  const duplicate = duplicateKey(value);
  return (
    <Fieldset legend="Custom fields">
      <Text muted>
        Extra details that assets in this category record, up to {MAX_CUSTOM_FIELDS}. Saving
        replaces the whole list.
      </Text>
      {value.map((field, index) => (
        <Inline key={index} gap="md">
          <Field
            label={`Key ${String(index + 1)}`}
            hint="Starts with a lower-case letter; letters and digits only."
            error={field.key === duplicate ? 'This key is used twice.' : undefined}
          >
            {(control) => (
              <Input
                {...control}
                required
                maxLength={40}
                pattern="[a-z][a-zA-Z0-9]{0,39}"
                value={field.key}
                onChange={(event) =>
                  onChange(replaceAt(value, index, { ...field, key: event.currentTarget.value }))
                }
              />
            )}
          </Field>
          <Field label={`Label ${String(index + 1)}`}>
            {(control) => (
              <Input
                {...control}
                required
                maxLength={60}
                value={field.label}
                onChange={(event) =>
                  onChange(replaceAt(value, index, { ...field, label: event.currentTarget.value }))
                }
              />
            )}
          </Field>
          <Field label={`Type ${String(index + 1)}`}>
            {(control) => (
              <Select
                {...control}
                value={field.type}
                onChange={(event) => {
                  const type = event.currentTarget.value;
                  if (isFieldType(type)) onChange(replaceAt(value, index, { ...field, type }));
                }}
              >
                {TYPES.map((type) => (
                  <option key={type.value} value={type.value}>
                    {type.label}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <Checkbox
            label={`Required ${String(index + 1)}`}
            checked={field.required}
            onChange={(event) =>
              onChange(replaceAt(value, index, { ...field, required: event.currentTarget.checked }))
            }
          />
          <Button
            variant="ghost"
            onClick={() => onChange(value.filter((_, position) => position !== index))}
          >
            Remove field {index + 1}
          </Button>
        </Inline>
      ))}
      <div>
        <Button
          variant="secondary"
          disabled={value.length >= MAX_CUSTOM_FIELDS}
          onClick={() =>
            onChange([...value, { key: '', label: '', type: 'text', required: false }])
          }
        >
          Add field
        </Button>
      </div>
    </Fieldset>
  );
}
