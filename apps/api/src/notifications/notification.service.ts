import { Injectable } from '@nestjs/common';
import type { DatabaseClient } from '../database/prisma.service';
import { notificationText, recipientsWithoutActor } from './notification-rules';
import type { EventNotificationType } from './notification-rules';
import { NotificationRepository } from './notification.repository';
import type { NotificationEntityType } from './notification.repository';

export interface NotificationEvent {
  readonly type: EventNotificationType;
  readonly actorId: string;
  readonly assetId: string;
  readonly entityType: NotificationEntityType;
  readonly entityId: string;
  /** The employees the event concerns; nulls are skipped. */
  readonly employeeIds: readonly (string | null)[];
  /** Users to tell directly, such as the person who raised a maintenance request. */
  readonly userIds?: readonly string[];
  /** Also tell whoever holds the asset now (transfers, maintenance). */
  readonly includeHolder?: boolean;
}

/**
 * Writes event notifications in the caller's transaction, next to the event and its audit row
 * (BR-15, NOT-2), so a rolled-back event leaves none behind (T129).
 */
@Injectable()
export class NotificationService {
  constructor(private readonly notifications: NotificationRepository) {}

  async notify(database: DatabaseClient, event: NotificationEvent): Promise<void> {
    const asset = await this.notifications.assetLabel(database, event.assetId);
    const holder =
      event.includeHolder === true
        ? await this.notifications.holderOf(database, event.assetId)
        : null;
    const employeeIds = [...event.employeeIds, holder].flatMap((id) => (id === null ? [] : [id]));
    const recipients = recipientsWithoutActor(
      await this.notifications.eventRecipients(database, employeeIds, event.userIds ?? []),
      event.actorId,
    );
    const text = notificationText({ type: event.type, asset });
    await this.notifications.createMany(
      database,
      recipients.map((recipientId) => ({
        recipientId,
        type: event.type,
        ...text,
        assetId: event.assetId,
        entityType: event.entityType,
        entityId: event.entityId,
      })),
    );
  }
}
