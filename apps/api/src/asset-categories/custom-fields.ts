export const CUSTOM_FIELD_TYPES = ['text', 'number', 'date', 'boolean'] as const;
export type CustomFieldType = (typeof CUSTOM_FIELD_TYPES)[number];

export const MAX_CUSTOM_FIELDS = 20;
export const CUSTOM_FIELD_KEY_PATTERN = /^[a-z][a-zA-Z0-9]{0,39}$/;
export const MAX_CUSTOM_FIELD_LABEL_LENGTH = 60;

/** One extra field an asset of a category records, such as a laptop's RAM size. */
export interface CustomFieldDefinition {
  readonly key: string;
  readonly label: string;
  readonly type: CustomFieldType;
  readonly required: boolean;
}

function isCustomFieldType(value: unknown): value is CustomFieldType {
  return CUSTOM_FIELD_TYPES.some((type) => type === value);
}

function readDefinition(value: unknown): CustomFieldDefinition | undefined {
  if (typeof value !== 'object' || value === null) {
    return undefined;
  }
  const record: Record<string, unknown> = { ...value };
  const { key, label, type, required } = record;
  if (
    typeof key !== 'string' ||
    !CUSTOM_FIELD_KEY_PATTERN.test(key) ||
    typeof label !== 'string' ||
    label.length === 0 ||
    label.length > MAX_CUSTOM_FIELD_LABEL_LENGTH ||
    !isCustomFieldType(type) ||
    typeof required !== 'boolean'
  ) {
    return undefined;
  }
  return { key, label, type, required };
}

/**
 * Reads definitions stored as JSON. The API is the only writer, but the column is plain JSON,
 * so anything that does not have the expected shape is dropped rather than trusted.
 */
export function readCustomFieldDefinitions(value: unknown): CustomFieldDefinition[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value
    .map((item) => readDefinition(item))
    .filter((item): item is CustomFieldDefinition => item !== undefined)
    .slice(0, MAX_CUSTOM_FIELDS);
}

/** Returns the first key used more than once, ignoring case, or undefined. */
export function findDuplicateKey(definitions: readonly { key: string }[]): string | undefined {
  const seen = new Set<string>();
  for (const { key } of definitions) {
    const normalized = key.toLowerCase();
    if (seen.has(normalized)) {
      return key;
    }
    seen.add(normalized);
  }
  return undefined;
}
