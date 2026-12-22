import type { OrganizationSettings } from '@/lib/api-types';

export interface SettingOptions {
  readonly currencies: readonly string[];
  readonly timeZones: readonly string[];
}

/** Keeps the current value in the list, so a stored choice is never silently dropped. */
function withCurrent(values: readonly string[], current: string): string[] {
  return values.includes(current) ? [...values] : [current, ...values];
}

/**
 * The choices for the settings form. Call it on the server and pass the result down: Node and
 * each browser know slightly different lists, so building them again in the browser would not
 * match the page the server sent.
 */
export function settingOptions(
  settings: Pick<OrganizationSettings, 'currency' | 'timeZone'>,
): SettingOptions {
  return {
    currencies: withCurrent(Intl.supportedValuesOf('currency'), settings.currency),
    // The runtime's list may leave out UTC or name a zone differently from the stored one.
    timeZones: withCurrent(
      withCurrent(Intl.supportedValuesOf('timeZone'), 'UTC'),
      settings.timeZone,
    ),
  };
}
