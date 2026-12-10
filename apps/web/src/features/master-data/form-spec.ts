/** Describes one form field. Plain data, so a server page can pass it to the client form. */
export interface FieldSpec {
  readonly name: string;
  readonly label: string;
  readonly kind: 'text' | 'email' | 'tel' | 'textarea' | 'select';
  readonly required?: boolean;
  readonly maxLength?: number;
  readonly hint?: string;
  /** Sent only when creating; codes cannot change afterwards. */
  readonly createOnly?: boolean;
  /** An empty value is sent as null, which clears the field. */
  readonly nullable?: boolean;
  /** Choices for a select. An empty first choice is added for nullable fields. */
  readonly options?: readonly SelectOption[];
  /** Shown upper-cased while typing; the API stores codes upper-case. */
  readonly upperCase?: boolean;
}

export interface SelectOption {
  readonly value: string;
  readonly label: string;
}

export type FormValues = Readonly<Record<string, string>>;

export type FormMode = 'create' | 'update';

/**
 * Builds the request body from the form's values: only the described fields, trimmed,
 * with empty nullable values sent as null. Unknown inputs never reach the API.
 */
export function buildBody(
  fields: readonly FieldSpec[],
  values: FormValues,
  mode: FormMode,
): Record<string, string | null> {
  const body: Record<string, string | null> = {};
  for (const field of fields) {
    if (field.createOnly === true && mode === 'update') continue;
    const value = (values[field.name] ?? '').trim();
    body[field.name] = value === '' && field.nullable === true ? null : value;
  }
  return body;
}

/** Starting values for the form, from an existing record or blank. */
export function initialValues(
  fields: readonly FieldSpec[],
  record: Readonly<Record<string, unknown>> = {},
): FormValues {
  return Object.fromEntries(
    fields.map((field) => {
      const value = record[field.name];
      return [field.name, typeof value === 'string' ? value : ''];
    }),
  );
}

/** Select options for records, labelled with their code or a second detail. */
export function toOptions<T>(
  records: readonly T[],
  value: (record: T) => string,
  label: (record: T) => string,
): readonly SelectOption[] {
  return records.map((record) => ({ value: value(record), label: label(record) }));
}
