import type { CustomFieldDefinition } from '../asset-categories/custom-fields';
import { badRequest } from '../common/app-error';

export type CustomValue = string | number | boolean;
export type CustomValues = Record<string, CustomValue>;

export const MAX_CUSTOM_TEXT_LENGTH = 500;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function invalid(detail: string): never {
  throw badRequest(
    'INVALID_CUSTOM_VALUES',
    `Custom field values do not match the category: ${detail}`,
  );
}

/** A real calendar day: 2027-02-29 is refused because it rolls over to March. */
function isCalendarDate(value: string): boolean {
  if (!DATE_PATTERN.test(value)) {
    return false;
  }
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
}

function matchesType(definition: CustomFieldDefinition, value: unknown): value is CustomValue {
  switch (definition.type) {
    case 'text':
      return typeof value === 'string' && value.length <= MAX_CUSTOM_TEXT_LENGTH;
    case 'number':
      return typeof value === 'number' && Number.isFinite(value);
    case 'date':
      return typeof value === 'string' && isCalendarDate(value);
    case 'boolean':
      return typeof value === 'boolean';
  }
}

/**
 * Checks values against the category's definitions and returns only the defined, non-null ones.
 * Unknown keys are refused rather than dropped, so a typo is reported instead of lost.
 */
export function validateCustomValues(
  definitions: readonly CustomFieldDefinition[],
  values: unknown,
): CustomValues {
  if (typeof values !== 'object' || values === null || Array.isArray(values)) {
    invalid('expected an object');
  }
  const input: Record<string, unknown> = { ...values };
  const known = new Set(definitions.map((definition) => definition.key));
  const unknownKey = Object.keys(input).find((key) => !known.has(key));
  if (unknownKey !== undefined) {
    invalid(`unknown field ${unknownKey}`);
  }
  const result: CustomValues = {};
  for (const definition of definitions) {
    const value = input[definition.key];
    if (value === undefined || value === null) {
      if (definition.required) {
        invalid(`${definition.key} is required`);
      }
      continue;
    }
    if (!matchesType(definition, value)) {
      invalid(`${definition.key} must be a ${definition.type}`);
    }
    result[definition.key] = value;
  }
  return result;
}

/**
 * Reads values stored as JSON. The API is the only writer, but the column is plain JSON, so
 * anything that is not a text, number or yes/no value is left out rather than trusted.
 */
export function readCustomValues(value: unknown): CustomValues {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return {};
  }
  const result: CustomValues = {};
  for (const [key, item] of Object.entries(value)) {
    if (typeof item === 'string' || typeof item === 'boolean') {
      result[key] = item;
    } else if (typeof item === 'number' && Number.isFinite(item)) {
      result[key] = item;
    }
  }
  return result;
}
