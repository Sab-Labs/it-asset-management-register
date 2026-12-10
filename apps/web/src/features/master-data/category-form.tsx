'use client';

import { useState } from 'react';
import type { ReactNode } from 'react';
import type { CustomFieldDefinition } from '@/lib/api-types';
import { CustomFieldsEditor } from './custom-fields-editor';
import type { FieldSpec, FormMode, FormValues } from './form-spec';
import { ResourceForm } from './resource-form';

export interface CategoryFormProps {
  readonly fields: readonly FieldSpec[];
  readonly initial: FormValues;
  readonly initialCustomFields: readonly CustomFieldDefinition[];
  readonly mode: FormMode;
  readonly apiPath: string;
  readonly expectedUpdatedAt?: string;
  readonly submitLabel: string;
}

/** The shared resource form plus the category's custom field definitions. */
export function CategoryForm({ initialCustomFields, ...props }: CategoryFormProps): ReactNode {
  const [customFields, setCustomFields] =
    useState<readonly CustomFieldDefinition[]>(initialCustomFields);
  return (
    <ResourceForm
      {...props}
      basePath="/asset-categories"
      extraBody={{ customFieldDefinitions: customFields }}
    >
      <CustomFieldsEditor value={customFields} onChange={setCustomFields} />
    </ResourceForm>
  );
}
