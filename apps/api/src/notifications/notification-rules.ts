import { expiryOf } from '../warranty/warranty-rules';

/** The daily expiry job's local hour in the organization time zone (NOT-3). */
export const JOB_HOUR = 6;

const MAX_MESSAGE_LENGTH = 300;
const MAX_NAME_LENGTH = 80;

export type EventNotificationType =
  | 'ASSET_ALLOCATED'
  | 'ASSET_RETURNED'
  | 'ASSET_TRANSFERRED'
  | 'MAINTENANCE_CREATED'
  | 'MAINTENANCE_COMPLETED'
  | 'ASSET_RETIRED';

export type ExpiryNotificationType = 'WARRANTY_EXPIRY' | 'AMC_EXPIRY';

export interface AssetLabel {
  readonly assetTag: string;
  readonly name: string;
}

export type TextInput =
  | { readonly type: EventNotificationType; readonly asset: AssetLabel }
  | {
      readonly type: ExpiryNotificationType;
      readonly asset: AssetLabel;
      readonly endDate: string;
      readonly reminderDay: number;
    };

export interface NotificationText {
  readonly title: string;
  readonly message: string;
}

/** Each recipient once, in first-seen order, never the person who acted (NOT-2). */
export function recipientsWithoutActor(
  userIds: readonly string[],
  actorId: string | undefined,
): string[] {
  return [...new Set(userIds)].filter((id) => id !== actorId);
}

function label(asset: AssetLabel): string {
  const name =
    asset.name.length > MAX_NAME_LENGTH
      ? `${asset.name.slice(0, MAX_NAME_LENGTH - 1)}…`
      : asset.name;
  return `${asset.assetTag} (${name})`;
}

/** Fixed templates: the asset tag and name and the event, nothing else (NOT-4, T128). */
export function notificationText(input: TextInput): NotificationText {
  const asset = label(input.asset);
  switch (input.type) {
    case 'ASSET_ALLOCATED':
      return { title: 'Asset allocated', message: `${asset} was allocated.` };
    case 'ASSET_RETURNED':
      return {
        title: 'Asset returned',
        message: `${asset} was returned and awaits inspection.`,
      };
    case 'ASSET_TRANSFERRED':
      return { title: 'Transfer requested', message: `A transfer of ${asset} was requested.` };
    case 'MAINTENANCE_CREATED':
      return {
        title: 'Maintenance requested',
        message: `A maintenance request was raised for ${asset}.`,
      };
    case 'MAINTENANCE_COMPLETED':
      return { title: 'Maintenance completed', message: `Maintenance of ${asset} is complete.` };
    case 'ASSET_RETIRED':
      return { title: 'Asset retired', message: `${asset} was retired.` };
    case 'WARRANTY_EXPIRY':
    case 'AMC_EXPIRY': {
      const what = input.type === 'WARRANTY_EXPIRY' ? 'warranty' : 'AMC contract';
      const when =
        input.reminderDay === 0
          ? `ends today, ${input.endDate}.`
          : `ends on ${input.endDate} (${String(input.reminderDay)}-day reminder).`;
      return {
        title: input.type === 'WARRANTY_EXPIRY' ? 'Warranty expiring' : 'AMC contract expiring',
        message: `The ${what} of ${asset} ${when}`.slice(0, MAX_MESSAGE_LENGTH),
      };
    }
  }
}

/** The reminder interval reached on `today`, or null outside the window (BR-27). */
export function expiryReminder(
  endDate: string,
  today: string,
  reminderDays: readonly number[],
): number | null {
  return expiryOf(endDate, today, reminderDays).reminderDay;
}

/** Once a day, from the job hour in the organization time zone (NOT-3). */
export function shouldRunExpiryJob(
  now: { readonly date: string; readonly hour: number },
  lastRunDate: string | null,
): boolean {
  return now.hour >= JOB_HOUR && lastRunDate !== now.date;
}
