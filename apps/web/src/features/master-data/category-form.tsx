'use client';

import { useState } from 'react';
import type { ReactNode } from 'react';
import { Field, Input } from '@/design-system';
import type { CustomFieldDefinition } from '@/lib/api-types';
import { CustomFieldsEditor } from './custom-fields-editor';
import type { FieldSpec, FormMode, FormValues } from './form-spec';
import { ResourceForm } from './resource-form';

export interface CategoryDefaults {
  readonly usefulLifeYears: number | null;
  readonly residualPercent: string | null;
}

export interface CategoryFormProps {
  readonly fields: readonly FieldSpec[];
  readonly initial: FormValues;
  readonly initialCustomFields: readonly CustomFieldDefinition[];
  readonly initialDefaults?: CategoryDefaults;
  readonly mode: FormMode;
  readonly apiPath: string;
  readonly expectedUpdatedAt?: string;
  readonly submitLabel: string;
}

/**
 * Whole numbers go as numbers; anything else goes as typed so the API refuses it with a
 * validation message instead of it being silently dropped.
 */
function lifeValue(text: string): number | string | null {
  const value = text.trim();
  if (value === '') return null;
  return /^\d+$/.test(value) ? Number(value) : value;
}

function percentValue(text: string): string | null {
  const value = text.trim();
  return value === '' ? null : value;
}

/** The shared resource form plus custom field definitions and depreciation defaults (DPR-3). */
export function CategoryForm({
  initialCustomFields,
  initialDefaults = { usefulLifeYears: null, residualPercent: null },
  ...props
}: CategoryFormProps): ReactNode {
  const [customFields, setCustomFields] =
    useState<readonly CustomFieldDefinition[]>(initialCustomFields);
  const [life, setLife] = useState(
    initialDefaults.usefulLifeYears === null ? '' : String(initialDefaults.usefulLifeYears),
  );
  const [percent, setPercent] = useState(initialDefaults.residualPercent ?? '');
  return (
    <ResourceForm
      {...props}
      basePath="/asset-categories"
      extraBody={{
        customFieldDefinitions: customFields,
        defaultUsefulLifeYears: lifeValue(life),
        defaultResidualPercent: percentValue(percent),
      }}
    >
      <CustomFieldsEditor value={customFields} onChange={setCustomFields} />
      <Field
        label="Default useful life (years)"
        hint="Given to new assets of this category. Whole years, 1 to 50; empty for none."
      >
        {(control) => (
          <Input
            {...control}
            inputMode="numeric"
            value={life}
            onChange={(event) => setLife(event.currentTarget.value)}
          />
        )}
      </Field>
      <Field
        label="Default residual value (% of cost)"
        hint="Given to new assets that have a cost. 0 to 100; empty for none."
      >
        {(control) => (
          <Input
            {...control}
            inputMode="decimal"
            value={percent}
            onChange={(event) => setPercent(event.currentTarget.value)}
          />
        )}
      </Field>
    </ResourceForm>
  );
}
