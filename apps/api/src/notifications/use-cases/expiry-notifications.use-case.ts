import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { addDays } from '../../warranty/warranty-rules';
import { expiryReminder, notificationText } from '../notification-rules';
import type { ExpiryNotificationType } from '../notification-rules';
import { NotificationRepository } from '../notification.repository';
import type { NewNotification, NotificationEntityType } from '../notification.repository';

function dateOnly(value: Date): string {
  return value.toISOString().slice(0, 10);
}

function toDate(value: string): Date {
  return new Date(`${value}T00:00:00.000Z`);
}

interface Expiring {
  readonly type: ExpiryNotificationType;
  readonly assetId: string;
  readonly assetTag: string;
  readonly name: string;
  readonly endDate: string;
  readonly entityType: NotificationEntityType;
  readonly entityId: string;
  /** Without the interval: the end date or contract makes a renewal start afresh. */
  readonly keyPrefix: string;
}

/**
 * The daily warranty, AMC and software licence expiry alerts for Asset Managers (NOT-1, NOT-3, BR-27). Keys are
 * unique per recipient, so a rerun, or a second API instance, adds nothing (T130).
 */
@Injectable()
export class ExpiryNotificationsUseCase {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationRepository,
  ) {}

  timeZone(): Promise<string> {
    return this.notifications.expirySettings().then((settings) => settings.timeZone);
  }

  /** Returns how many notifications were added. */
  async run(today: string): Promise<number> {
    const { reminderDays } = await this.notifications.expirySettings();
    const from = toDate(today);
    const to = toDate(addDays(today, Math.max(0, ...reminderDays)));
    const [warranties, contracts, licenses, recipients] = await Promise.all([
      this.notifications.warrantiesEnding(from, to),
      this.notifications.latestContractsEnding(from, to),
      this.notifications.licensesEnding(from, to),
      this.notifications.assetManagerIds(),
    ]);
    const expiring: Expiring[] = [
      ...warranties.map((item) => ({
        type: 'WARRANTY_EXPIRY' as const,
        assetId: item.assetId,
        assetTag: item.assetTag,
        name: item.name,
        endDate: dateOnly(item.endDate),
        entityType: 'asset' as const,
        entityId: item.assetId,
        keyPrefix: `warranty:${item.assetId}:${dateOnly(item.endDate)}`,
      })),
      ...contracts.map((item) => ({
        type: 'AMC_EXPIRY' as const,
        assetId: item.assetId,
        assetTag: item.assetTag,
        name: item.name,
        endDate: dateOnly(item.endDate),
        entityType: 'amc_contract' as const,
        entityId: item.contractId,
        keyPrefix: `amc:${item.contractId}`,
      })),
    ];
    const rows: NewNotification[] = expiring.flatMap((item) => {
      const reminderDay = expiryReminder(item.endDate, today, reminderDays);
      if (reminderDay === null) return [];
      const text = notificationText({
        type: item.type,
        asset: { assetTag: item.assetTag, name: item.name },
        endDate: item.endDate,
        reminderDay,
      });
      return recipients.map((recipientId) => ({
        recipientId,
        type: item.type,
        ...text,
        assetId: item.assetId,
        entityType: item.entityType,
        entityId: item.entityId,
        dedupeKey: `${item.keyPrefix}:${String(reminderDay)}`,
      }));
    });
    const licenseRows: NewNotification[] = licenses.flatMap((item) => {
      const endDate = dateOnly(item.endDate);
      const reminderDay = expiryReminder(endDate, today, reminderDays);
      if (reminderDay === null) return [];
      const type = 'LICENSE_EXPIRY';
      const text = notificationText({ type, name: item.name, endDate, reminderDay });
      return recipients.map((recipientId) => ({
        recipientId,
        type,
        ...text,
        assetId: null,
        entityType: 'software_license',
        entityId: item.licenseId,
        dedupeKey: `license:${item.licenseId}:${endDate}:${String(reminderDay)}`,
      }));
    });
    return this.notifications.createMany(this.prisma, [...rows, ...licenseRows]);
  }
}
